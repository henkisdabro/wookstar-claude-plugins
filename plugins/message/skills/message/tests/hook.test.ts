import { describe, test, expect } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

// End-to-end exercise of the plugin's PostToolUse hook: feed it a Write-tool
// JSON payload, expect it to launch a server, record its state file, and reuse
// the live server (without relaunching) on a second invocation.
//
// MESSAGE_NO_OPEN=1 is passed through the hook's inherited env so serve.ts
// never opens a real browser during the test, and MESSAGE_TAILNET=0 keeps
// Tailscale out of it. CLAUDE_PLUGIN_ROOT is left
// unset - the hook's import.meta.dirname fallback must resolve it.

const HOOK = resolve(import.meta.dir, "..", "..", "..", "hooks", "auto-serve-fragment.ts");

const FRAGMENT_CONTENT = `---
to: recipient@example.com
subject: Hook e2e
---

Hello from the hook test.

Best,
Test
`;

async function runHook(projectDir: string, fragmentPath: string, env: Record<string, string> = {}, args: string[] = []): Promise<number> {
  const input = JSON.stringify({ tool_input: { file_path: fragmentPath } });
  const proc = Bun.spawn(["bun", "run", HOOK, ...args], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir, MESSAGE_NO_OPEN: "1", MESSAGE_REMOTE: "0", MESSAGE_TAILNET: "0", ...env },
    stdin: args.length ? "ignore" : Buffer.from(input),
    stdout: "ignore",
    stderr: "ignore",
  });
  return proc.exited;
}

// What SKILL.md step 3 prints for a fragment: the URL, then any note.
function readState(projectDir: string, fragment: string): { url: string; note: string } {
  const text = readFileSync(join(projectDir, ".claude", ".message-previews", basename(fragment, ".fragment.md") + ".txt"), "utf8");
  const [first, ...rest] = text.trimEnd().split("\n");
  return first.startsWith("http") ? { url: first, note: rest.join("\n") } : { url: "", note: text.trimEnd() };
}

function killServerOnPort(url: string): void {
  if (process.platform === "win32") return;
  const port = new URL(url).port;
  if (!port) return;
  // -sTCP:LISTEN so only the server dies - a bare port match would also hit
  // this test process's own keep-alive fetch connection.
  Bun.spawnSync(["bash", "-c", `lsof -ti tcp:${port} -sTCP:LISTEN | xargs kill 2>/dev/null`]);
}

describe("auto-serve-fragment hook", () => {
  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "launches a server, writes state, and reuses it on re-fire",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-"));
      const draftsDir = join(projectDir, "drafts");
      await mkdir(draftsDir, { recursive: true });
      const fragment = join(draftsDir, "2026-01-01_test_hook-e2e.fragment.md");
      await Bun.write(fragment, FRAGMENT_CONTENT);

      let url = "";
      try {
        // First fire: cold start - must launch and record a URL.
        expect(await runHook(projectDir, fragment)).toBe(0);
        const first = readState(projectDir, fragment);
        url = first.url;
        expect(url).toStartWith("http://127.0.0.1:");

        // The server must answer the /check-modified contract the hook's own
        // reuse probe depends on.
        const res = await fetch(new URL("check-modified", url));
        expect(res.ok).toBe(true);
        const data = (await res.json()) as { mtime?: unknown };
        expect(typeof data.mtime).toBe("number");

        // Second fire: must reuse the live server (same URL, no relaunch).
        expect(await runHook(projectDir, fragment)).toBe(0);
        // A local session has no note under the URL.
        expect(readState(projectDir, fragment)).toEqual({ url, note: "" });

        // By hand, with the path as an argument (SKILL.md, "Preview died").
        expect(await runHook(projectDir, "", {}, [fragment])).toBe(0);
        expect(readState(projectDir, fragment).url).toBe(url);
      } finally {
        if (url) killServerOnPort(url);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "a recorded port now serving another draft is not reused",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-other-"));
      const a = join(projectDir, "a.fragment.md");
      const b = join(projectDir, "b.fragment.md");
      await Bun.write(a, FRAGMENT_CONTENT);
      await Bun.write(b, FRAGMENT_CONTENT);
      const urls: string[] = [];
      try {
        expect(await runHook(projectDir, a)).toBe(0);
        urls.push(readState(projectDir, a).url);
        // b's record points at the port a's server now holds.
        await Bun.write(join(projectDir, ".claude", ".message-previews", "b.txt"), urls[0] + "\n");
        expect(await runHook(projectDir, b)).toBe(0);
        urls.push(readState(projectDir, b).url);
        expect(urls[1]).toStartWith("http://127.0.0.1:");
        expect(urls[1]).not.toBe(urls[0]);
      } finally {
        for (const u of urls) if (u) killServerOnPort(u);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "a first draft that fails to build is noted at once, without a URL",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-fail-"));
      const fragment = join(projectDir, "bad.fragment.md");
      await Bun.write(fragment, "---\nsubject: No recipient\n---\n\nBody\n");
      try {
        const started = Date.now();
        expect(await runHook(projectDir, fragment)).toBe(0);
        // A build error ends the wait, rather than the 10 s start deadline.
        expect(Date.now() - started).toBeLessThan(8000);
        // The note carries the error, so the agent can fix the fragment.
        expect(readState(projectDir, fragment)).toEqual({ url: "", note: "Build error: Missing required field: to" });
      } finally {
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "an edit that breaks a live draft is noted under its URL, and gone once fixed",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-break-"));
      const fragment = join(projectDir, "live.fragment.md");
      let url = "";
      try {
        await Bun.write(fragment, FRAGMENT_CONTENT);
        expect(await runHook(projectDir, fragment)).toBe(0);
        url = readState(projectDir, fragment).url;
        // At once after the write, as Claude Code runs it.
        await Bun.write(fragment, FRAGMENT_CONTENT.replace("Hello", "Hello \u2014"));
        expect(await runHook(projectDir, fragment)).toBe(0);
        expect(readState(projectDir, fragment)).toEqual({ url, note: 'Build error: Em/en dash in body - replace with " - "' });
        await Bun.write(fragment, FRAGMENT_CONTENT);
        expect(await runHook(projectDir, fragment)).toBe(0);
        expect(readState(projectDir, fragment)).toEqual({ url, note: "" });
      } finally {
        if (url) killServerOnPort(url);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "drafts served at the same moment each keep their own link",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-many-"));
      const drafts = ["a", "b", "c", "d"].map((n) => join(projectDir, `${n}.fragment.md`));
      let urls: string[] = [];
      try {
        await Promise.all(drafts.map((d) => Bun.write(d, FRAGMENT_CONTENT)));
        await Promise.all(drafts.map((d) => runHook(projectDir, d)));
        urls = drafts.map((d) => readState(projectDir, d).url);
        const served = await Promise.all(urls.map(async (u) =>
          ((await (await fetch(u + "check-modified")).json()) as { fragment: string }).fragment));
        expect(served).toEqual(drafts);
      } finally {
        for (const u of urls) if (u) killServerOnPort(u);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "a server too busy to answer at once is kept, not replaced",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-busy-"));
      const fragment = join(projectDir, "busy.fragment.md");
      await Bun.write(fragment, FRAGMENT_CONTENT);
      // Answers for this draft, but the first time only after 1.5 s.
      let asked = 0;
      const busy = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch() {
        if (asked++ === 0) await Bun.sleep(1500);
        return Response.json({ mtime: 1, source: Number.MAX_SAFE_INTEGER, error: null, remote: null, fragment });
      } });
      const url = `http://127.0.0.1:${busy.port}/`;
      try {
        await mkdir(join(projectDir, ".claude", ".message-previews"), { recursive: true });
        await writeFile(join(projectDir, ".claude", ".message-previews", "busy.txt"), url + "\n");
        expect(await runHook(projectDir, fragment)).toBe(0);
        const after = readState(projectDir, fragment).url;
        if (after !== url) killServerOnPort(after);
        expect(after).toBe(url);
      } finally {
        busy.stop(true);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test.skipIf(!existsSync(HOOK) || process.platform === "win32")(
    "records the server's remote note beside the URL, and keeps it on re-fire",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-remote-"));
      const fragment = join(projectDir, "2026-01-01_test_remote.fragment.md");
      await Bun.write(fragment, FRAGMENT_CONTENT);
      let url = "";
      try {
        expect(await runHook(projectDir, fragment, { MESSAGE_REMOTE: "1" })).toBe(0);
        const { url: first, note } = readState(projectDir, fragment);
        url = first;
        expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
        expect(note).toStartWith("remote-preview: on");
        expect(note).toContain(`:127.0.0.1:${new URL(url).port} <ssh-host>`);

        expect(await runHook(projectDir, fragment, { MESSAGE_REMOTE: "1" })).toBe(0);
        expect(readState(projectDir, fragment)).toEqual({ url, note });
      } finally {
        if (url) killServerOnPort(url);
        await rm(projectDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  test("ignores non-fragment writes", async () => {
    const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-skip-"));
    try {
      expect(await runHook(projectDir, join(projectDir, "notes.md"))).toBe(0);
      expect(existsSync(join(projectDir, ".claude"))).toBe(false);
    } finally {
      await rm(projectDir, { recursive: true, force: true });
    }
  });
});
