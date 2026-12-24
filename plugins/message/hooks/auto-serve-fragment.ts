#!/usr/bin/env bun
// PostToolUse hook: auto-builds and serves .fragment.md files written or
// edited by Claude. Cross-platform - runs under Bun on macOS, Linux, WSL2,
// and native Windows.
//
// serve.ts self-opens the browser exactly once, the instant its port is
// ready, so this hook never opens anything itself. It launches serve.ts at
// most once per fragment - when a live server is found the hook returns
// early and the existing tab hot-reloads in place (no new tab per edit).
//
// State: ${CLAUDE_PROJECT_DIR}/.claude/.message-previews/ and then the
// fragment's absolute path plus .txt: one file per fragment, so drafts served at
// the same moment, or of one name in two folders, never overwrite each other's
// entry and the agent reads the link of its own draft. It holds the preview URL,
// then the server's remote note (scripts/remote.ts) if there is one. A `Build error:` line takes the note's place, alone when no server runs.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";

const PROJECT_DIR = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
// CLAUDE_PLUGIN_ROOT is always set when Claude Code invokes a plugin hook;
// the import.meta.dirname fallback is for direct `bun run` testing.
const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT ?? resolve(import.meta.dirname, "..");
const SCRIPTS_DIR = join(PLUGIN_ROOT, "skills", "message", "scripts");
const SERVE_TS = join(SCRIPTS_DIR, "serve.ts");
const STATE_DIR = join(PROJECT_DIR, ".claude", ".message-previews");
// A Windows drive loses its colon, which a folder name cannot hold.
const stateFile = (absPath: string) => join(STATE_DIR, absPath.replace(/^([a-z]):/i, "$1") + ".txt");

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Uint8Array>) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function recordedUrl(absPath: string): string | null {
  try {
    return readFileSync(stateFile(absPath), "utf8").match(/^http:\S+/)?.[0] ?? null;
  } catch {
    return null;
  }
}

function writeState(absPath: string, ...lines: (string | null)[]): void {
  mkdirSync(dirname(stateFile(absPath)), { recursive: true });
  writeFileSync(stateFile(absPath), lines.filter(Boolean).join("\n") + "\n");
}

interface Status { source?: number; error?: string | null; remote?: string | null }

// How long to wait for a server that is up but busy: a rebuild around large
// images blocks it for seconds. A refused connection ends the wait at once.
const BUSY_MS = 8000;

// Probe the /check-modified JSON endpoint (not just the root) and require the
// expected shape, so a different app that happens to be on a reused port can't
// be mistaken for our server. Resolves to null when the URL is not our server
// for this fragment - an expired preview's port can since have gone to another
// draft's server.
async function probeServer(url: string, absPath: string, deadline: number): Promise<Status | null> {
  for (;;) {
    try {
      const res = await fetch(new URL("check-modified", url), { signal: AbortSignal.timeout(1000) });
      if (!res.ok) return null;
      const data = (await res.json()) as Status & { mtime?: unknown; fragment?: unknown };
      if (typeof data?.mtime !== "number") return null;
      if (typeof data.fragment === "string" && data.fragment !== absPath) return null;
      return data;
    } catch (err) {
      if ((err as Error)?.name !== "TimeoutError" || Date.now() > deadline) return null;
    }
  }
}

// The server's word on the draft as it is now on disk. It rebuilds a moment
// after a save, so wait until its last build was made from this version. With
// MESSAGE_TAILNET=1 (or a remote session's tailnet hint) the note also says
// "tailnet: pending" until Tailscale answers, usually within two seconds; wait
// that out too, so the agent relays the tailnet link. The browser is already
// open on the local URL, so nothing local waits.
async function settledStatus(url: string, absPath: string): Promise<Status | null> {
  const deadline = Date.now() + BUSY_MS;
  const written = existsSync(absPath) ? statSync(absPath).mtimeMs : 0;
  let status = await probeServer(url, absPath, deadline);
  const pending = (s: Status) => (s.source !== undefined && s.source < written) || !!s.remote?.includes("tailnet: pending");
  while (status && pending(status) && Date.now() < deadline) {
    await Bun.sleep(100);
    status = await probeServer(url, absPath, deadline);
  }
  return status;
}

// Resolves to the server's URL, or to the reason it gave none.
async function spawnServer(absPath: string): Promise<{ url: string } | { error: string }> {
  const logFile = join(tmpdir(), `msg-serve-${process.pid}-${Date.now()}.log`);
  const errFile = `${logFile}.err`;

  // Inherit env (so MESSAGE_NO_OPEN=1 set externally still suppresses the
  // browser, e.g. in tests) but never force it - serve.ts owns the single
  // browser-open, fired once when its port is ready.
  // The bun running this hook, so a bun reached by absolute path (not on
  // PATH) also runs the server.
  const proc = Bun.spawn([process.execPath, "run", SERVE_TS, absPath], {
    env: { ...process.env },
    stdin: "ignore",
    stdout: Bun.file(logFile),
    stderr: Bun.file(errFile),
  });
  // Detach so this hook can exit while the server keeps running.
  if (typeof proc.unref === "function") proc.unref();

  // serve.ts prints: line 1 = output HTML path, line 2 = http://127.0.0.1:PORT/
  // Poll up to 10 s - a first-ever run also cold-starts Bun and builds. A
  // build error exits the server at once, so stop waiting when it does.
  let exited = false;
  proc.exited.then(() => { exited = true; });
  for (let i = 0; i < 100; i++) {
    await Bun.sleep(100);
    try {
      const lines = readFileSync(logFile, "utf8").split("\n").filter(Boolean);
      if (lines.length >= 2) return { url: lines[1].trim() };
    } catch {
      // log not flushed yet
    }
    if (exited) break;
  }
  if (!exited) proc.kill();
  let error = exited ? "serve.ts exited without a URL" : "serve.ts gave no URL within 10 s";
  try {
    const line = readFileSync(errFile, "utf8").split("\n").find((l) => l.startsWith("Build error: "));
    if (line) error = line.trim();
  } catch {
    // no stderr written
  }
  rmSync(logFile, { force: true });
  rmSync(errFile, { force: true });
  return { error };
}

function parseFilePath(input: string): string | null {
  try {
    const data = JSON.parse(input);
    const path = data?.tool_input?.file_path;
    return typeof path === "string" && path ? path : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  // A path given as an argument is a run by hand (SKILL.md, "Preview died").
  const filePath = process.argv[2] ?? parseFilePath(await readStdin());
  // Fires on any *.fragment.md, wherever the project keeps its drafts.
  if (!filePath || !filePath.endsWith(".fragment.md")) return;

  const absPath = resolve(isAbsolute(filePath) ? filePath : join(PROJECT_DIR, filePath));
  try {
    await serve(absPath);
  } catch (err) {
    fail(absPath, String(err));
  }
}

// Whenever the fragment just written cannot be served, its state file must not
// keep an old URL: that reads as a live preview and gets relayed to the user,
// who finds nothing listening. The reason goes there instead: a build error
// tells the agent to fix the fragment rather than fall back blind.
function fail(absPath: string, reason: string): void {
  console.error(`[auto-serve-fragment] ${reason}`);
  writeState(absPath, reason);
}

async function serve(absPath: string): Promise<void> {
  // The state files of 4.6 and earlier. A session resumed across the update
  // still reads them, and they would hand it an older draft's link.
  for (const old of [".message-preview-url", ".message-preview-note", ".message-previews.json"]) {
    rmSync(join(PROJECT_DIR, ".claude", old), { force: true });
  }

  let url = recordedUrl(absPath);
  let status = url ? await settledStatus(url, absPath) : null;
  if (!url || !status) {
    if (!existsSync(SERVE_TS)) return fail(absPath, `serve.ts not found at ${SERVE_TS}`);
    const served = await spawnServer(absPath);
    if ("error" in served) return fail(absPath, served.error);
    url = served.url;
    writeState(absPath, url);
    status = await settledStatus(url, absPath);
  }
  // With a server already live, a browser tab was opened for this fragment on
  // the first serve (by serve.ts). That tab reloads itself in place - do NOT
  // relaunch or re-open anything.
  writeState(absPath, url, status?.error ? `Build error: ${status.error}` : status?.remote ?? null);
}

main().catch((err) => {
  // Fail open so the hook never blocks Claude, but surface errors to stderr
  // so they show up in Claude Code's hook diagnostics.
  console.error(`[auto-serve-fragment] ${err}`);
});
