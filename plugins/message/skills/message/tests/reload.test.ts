import { test, expect, describe, afterEach } from "bun:test";
import { writeFile, appendFile, rename, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { untilUrl, urlIn } from "./helpers";

const SERVE = join(import.meta.dir, "..", "scripts", "serve.ts");
const FRAGMENT = `---
to: a@b.com
subject: Reload test
---

Original body.
`;

interface Server {
  proc: ReturnType<typeof Bun.spawn>;
  port: string;
  path: string;
  dir: string;
}

const running: Server[] = [];

afterEach(async () => {
  for (const s of running.splice(0)) {
    try {
      s.proc.kill();
    } catch {
      /* already gone */
    }
    await rm(s.dir, { recursive: true, force: true }).catch(() => {});
  }
});

async function startServer(): Promise<Server> {
  const dir = await mkdtemp(join(tmpdir(), "msg-reload-"));
  const path = join(dir, "r.fragment.md");
  await writeFile(path, FRAGMENT, "utf-8");

  const proc = Bun.spawn(["bun", "run", SERVE, path], {
    env: { ...process.env, MESSAGE_NO_OPEN: "1", MESSAGE_TAILNET: "0" },
    stdout: "pipe",
    stderr: "ignore",
  });

  const port = new URL(urlIn(await untilUrl(proc))).port;
  const server: Server = { proc, port, path, dir };
  running.push(server);
  return server;
}

// Open a socket, run `trigger` (the edit), and resolve with the first WS
// message (or null on timeout).
async function reloadAfter(port: string, trigger: () => Promise<void>, timeoutMs = 5000) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise<void>((res, rej) => {
    ws.onopen = () => res();
    ws.onerror = () => rej(new Error("ws error"));
  });
  const got = new Promise<Record<string, unknown> | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    ws.onmessage = (e) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(String(e.data)));
      } catch {
        resolve(null);
      }
    };
  });
  await trigger();
  const msg = await got;
  try {
    ws.close();
  } catch {
    /* noop */
  }
  return msg;
}

describe("live reload", () => {
  test("reloads on an in-place append", async () => {
    const s = await startServer();
    const msg = await reloadAfter(s.port, () => appendFile(s.path, "\nAppended.\n"));
    expect(msg?.type).toBe("reload");
  }, 20_000);

  test("reloads on an atomic write and rename", async () => {
    const s = await startServer();
    const tmp = join(dirname(s.path), "r.new");
    const msg = await reloadAfter(s.port, async () => {
      await writeFile(tmp, FRAGMENT + "\nAtomic edit.\n", "utf-8");
      await rename(tmp, s.path);
    });
    expect(msg?.type).toBe("reload");
  }, 20_000);

  test("pushes an error message when an edit breaks the build", async () => {
    const s = await startServer();
    // Em dash trips validateFragment -> build error.
    const msg = await reloadAfter(s.port, () =>
      writeFile(s.path, FRAGMENT.replace("Original body.", "Broken — body."), "utf-8"),
    );
    expect(msg?.type).toBe("error");
    // The page then reloads, and must find the message and reload on the next one.
    const page = await (await fetch(`http://127.0.0.1:${s.port}/`)).text();
    expect(page).toContain("Em/en dash in body");
    expect(page).toContain("d.type==='error'");
  }, 20_000);

  test("the page and the server name the same version of the draft, until it is edited", async () => {
    const s = await startServer();
    const base = `http://127.0.0.1:${s.port}/`;
    const pageSource = async () => Number((await (await fetch(base)).text()).match(/data-source="([^"]*)"/)![1]);
    const serverSource = async () => ((await (await fetch(base + "check-modified")).json()) as { source: number }).source;
    const before = await pageSource();
    expect(before).toBe((await stat(s.path)).mtimeMs);
    expect(await serverSource()).toBe(before);
    await reloadAfter(s.port, () => appendFile(s.path, "\nAppended.\n"));
    expect(await serverSource()).toBeGreaterThan(before);
    expect(await pageSource()).toBe(await serverSource());
  }, 20_000);

  test("a built page deleted under the server is built again", async () => {
    const s = await startServer();
    await rm(s.path.replace(".fragment.md", ".html"));
    const res = await fetch(`http://127.0.0.1:${s.port}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Original body.");
  }, 20_000);
});
