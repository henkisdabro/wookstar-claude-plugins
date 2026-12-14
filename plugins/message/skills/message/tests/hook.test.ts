import { describe, test, expect } from "bun:test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// End-to-end exercise of the plugin's PostToolUse hook: feed it a Write-tool
// JSON payload, expect it to launch a server, record state files, and reuse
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

async function runHook(projectDir: string, fragmentPath: string, remote = "0"): Promise<number> {
  const input = JSON.stringify({ tool_input: { file_path: fragmentPath } });
  const proc = Bun.spawn(["bun", "run", HOOK], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir, MESSAGE_NO_OPEN: "1", MESSAGE_REMOTE: remote, MESSAGE_TAILNET: "0" },
    stdin: Buffer.from(input),
    stdout: "ignore",
    stderr: "ignore",
  });
  return proc.exited;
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
        const latestFile = join(projectDir, ".claude", ".message-preview-url");
        expect(existsSync(latestFile)).toBe(true);
        url = readFileSync(latestFile, "utf8").trim();
        expect(url).toStartWith("http://127.0.0.1:");

        // The server must answer the /check-modified contract the hook's own
        // reuse probe depends on.
        const res = await fetch(new URL("check-modified", url));
        expect(res.ok).toBe(true);
        const data = (await res.json()) as { mtime?: unknown };
        expect(typeof data.mtime).toBe("number");

        // Second fire: must reuse the live server (same URL, no relaunch).
        expect(await runHook(projectDir, fragment)).toBe(0);
        expect(readFileSync(latestFile, "utf8").trim()).toBe(url);

        // A local session leaves no remote note behind.
        expect(existsSync(join(projectDir, ".claude", ".message-preview-note"))).toBe(false);

        // Previews map keys by absolute fragment path.
        const previews = JSON.parse(
          readFileSync(join(projectDir, ".claude", ".message-previews.json"), "utf8"),
        );
        expect(previews[fragment]).toBe(url);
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
      const latestFile = join(projectDir, ".claude", ".message-preview-url");
      const urls: string[] = [];
      try {
        expect(await runHook(projectDir, a)).toBe(0);
        urls.push(readFileSync(latestFile, "utf8").trim());
        // b's record points at the port a's server now holds.
        await Bun.write(join(projectDir, ".claude", ".message-previews.json"), JSON.stringify({ [b]: urls[0] }));
        expect(await runHook(projectDir, b)).toBe(0);
        urls.push(readFileSync(latestFile, "utf8").trim());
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
    "a draft that fails to build clears the URL file at once and notes the error",
    async () => {
      const projectDir = await mkdtemp(join(tmpdir(), "hook-e2e-fail-"));
      const fragment = join(projectDir, "bad.fragment.md");
      await Bun.write(fragment, "---\nsubject: No recipient\n---\n\nBody\n");
      const latestFile = join(projectDir, ".claude", ".message-preview-url");
      await mkdir(join(projectDir, ".claude"), { recursive: true });
      await Bun.write(latestFile, "http://127.0.0.1:1/\n");
      try {
        const started = Date.now();
        expect(await runHook(projectDir, fragment)).toBe(0);
        expect(existsSync(latestFile)).toBe(false);
        // A build error ends the wait, rather than the 10 s start deadline.
        expect(Date.now() - started).toBeLessThan(8000);
        // The note carries the error, so the agent can fix the fragment.
        const note = readFileSync(join(projectDir, ".claude", ".message-preview-note"), "utf8");
        expect(note).toStartWith("Build error: ");
        expect(note).toContain("to");
      } finally {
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
      const noteFile = join(projectDir, ".claude", ".message-preview-note");
      let url = "";
      try {
        expect(await runHook(projectDir, fragment, "1")).toBe(0);
        url = readFileSync(join(projectDir, ".claude", ".message-preview-url"), "utf8").trim();
        // The URL file stays a bare URL; the note is its own file.
        expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
        const note = readFileSync(noteFile, "utf8");
        expect(note).toStartWith("remote-preview: on");
        expect(note).toContain(`:127.0.0.1:${new URL(url).port} <ssh-host>`);

        expect(await runHook(projectDir, fragment, "1")).toBe(0);
        expect(readFileSync(noteFile, "utf8")).toBe(note);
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
      expect(existsSync(join(projectDir, ".claude", ".message-preview-url"))).toBe(false);
    } finally {
      await rm(projectDir, { recursive: true, force: true });
    }
  });
});
