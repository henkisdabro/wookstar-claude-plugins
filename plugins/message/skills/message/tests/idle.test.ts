import { test, expect } from "bun:test";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { untilUrl, urlIn } from "./helpers";

const SERVE = join(import.meta.dir, "..", "scripts", "serve.ts");

// A connected preview tab must keep the server alive past
// the idle timeout; once the tab goes, the idle clock runs again.
test("an open tab keeps the server alive; closing it lets it idle out", async () => {
  const dir = await mkdtemp(join(tmpdir(), "msg-idle-"));
  const path = join(dir, "i.fragment.md");
  await writeFile(path, "---\nto: a@example.com\nsubject: Idle\n---\n\nBody\n", "utf-8");
  const proc = Bun.spawn(["bun", "run", SERVE, path, "--timeout", "1", "--no-open"], {
    env: { ...process.env, MESSAGE_TAILNET: "0" }, stdout: "pipe", stderr: "ignore",
  });
  try {
    const url = urlIn(await untilUrl(proc));
    const ws = new WebSocket(url.replace("http", "ws") + "ws");
    await new Promise((r) => (ws.onopen = r));
    // With --timeout 1 the idle check runs every 500 ms, so without the open
    // tab the server would have exited by about 1.5 s.
    await Bun.sleep(2000);
    expect(proc.exitCode).toBeNull();
    expect(ws.readyState).toBe(WebSocket.OPEN);
    ws.close();
    await Promise.race([proc.exited, Bun.sleep(4000)]);
    expect(proc.exitCode).toBe(0);
  } finally {
    proc.kill();
    await rm(dir, { recursive: true, force: true });
  }
}, 15000);

// A tab left open across an idle shutdown reconnects by itself only if the
// restarted server is back on the same port.
test("a restarted server comes back on the port its fragment had", async () => {
  const dir = await mkdtemp(join(tmpdir(), "msg-port-"));
  const path = join(dir, "p.fragment.md");
  await writeFile(path, "---\nto: a@example.com\nsubject: Port\n---\n\nBody\n", "utf-8");
  const run = async () => {
    const proc = Bun.spawn(["bun", "run", SERVE, path, "--timeout", "1", "--no-open"], {
      env: { ...process.env, MESSAGE_TAILNET: "0" }, stdout: "pipe", stderr: "ignore",
    });
    try {
      const url = urlIn(await untilUrl(proc));
      await Promise.race([proc.exited, Bun.sleep(4000)]);
      return new URL(url).port;
    } finally {
      proc.kill();
      await proc.exited;
    }
  };
  try {
    const first = await run();
    expect(await run()).toBe(first);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 15000);
