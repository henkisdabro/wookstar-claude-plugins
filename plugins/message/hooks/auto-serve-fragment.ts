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
// State files written into ${CLAUDE_PROJECT_DIR}/.claude/:
//   .message-preview-url    - URL of the most recently served fragment
//   .message-previews.json  - map of {absoluteFragmentPath: url} for all live servers
//   .message-preview-note   - the latest server's remote note (scripts/remote.ts);
//                             absent when the session is local

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";

const PROJECT_DIR = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
// CLAUDE_PLUGIN_ROOT is always set when Claude Code invokes a plugin hook;
// the import.meta.dirname fallback is for direct `bun run` testing.
const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT ?? resolve(import.meta.dirname, "..");
const SCRIPTS_DIR = join(PLUGIN_ROOT, "skills", "message", "scripts");
const SERVE_TS = join(SCRIPTS_DIR, "serve.ts");
const PREVIEWS_FILE = join(PROJECT_DIR, ".claude", ".message-previews.json");
const LATEST_FILE = join(PROJECT_DIR, ".claude", ".message-preview-url");
const NOTE_FILE = join(PROJECT_DIR, ".claude", ".message-preview-note");

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of process.stdin as AsyncIterable<Uint8Array>) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function readPreviews(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(PREVIEWS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeState(absPath: string, url: string): void {
  const data = readPreviews();
  // Skip the disk write when nothing has changed - common case when reusing
  // a still-alive server for the same fragment.
  if (data[absPath] === url && readLatest() === url) return;
  mkdirSync(dirname(PREVIEWS_FILE), { recursive: true });
  data[absPath] = url;
  writeFileSync(PREVIEWS_FILE, JSON.stringify(data, null, 2));
  // Newline-terminated so `cat url note` (SKILL.md, step 3) keeps them apart.
  writeFileSync(LATEST_FILE, url + "\n");
}

function pruneState(absPath: string): void {
  const data = readPreviews();
  if (!(absPath in data)) return;
  delete data[absPath];
  try {
    writeFileSync(PREVIEWS_FILE, JSON.stringify(data, null, 2));
  } catch {
    // Non-fatal - a stale entry just gets re-probed next time
  }
}

function readLatest(): string {
  try {
    return readFileSync(LATEST_FILE, "utf8").trim();
  } catch {
    return "";
  }
}

// The server's remote note, for the agent to relay (SKILL.md, step 3).
function writeNote(note: string | null): void {
  try {
    if (note) writeFileSync(NOTE_FILE, note);
    else rmSync(NOTE_FILE, { force: true });
  } catch {
    // Non-fatal - the note is advice, the URL file is the contract
  }
}

// Whenever the fragment just written cannot be served, the URL file (and its
// note) must not be left pointing at an older draft's port: a stale URL reads
// as a live preview and gets relayed to the user, who finds nothing listening.
function clearLatest(reason: string): void {
  console.error(`[auto-serve-fragment] ${reason}`);
  try {
    rmSync(LATEST_FILE, { force: true });
    rmSync(NOTE_FILE, { force: true });
  } catch {
    // Non-fatal - worst case the stale URL survives one more turn
  }
}

// Probe the /check-modified JSON endpoint (not just the root) and require the
// expected shape, so a different app that happens to be on a reused port can't
// be mistaken for our server. Resolves to the server's remote note (null when
// local), or false when the URL is not our server for this fragment - an
// expired preview's port can since have gone to another draft's server.
async function probeServer(url: string, absPath: string): Promise<string | null | false> {
  try {
    const res = await fetch(new URL("check-modified", url), {
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { mtime?: unknown; remote?: unknown; fragment?: unknown };
    if (typeof data?.mtime !== "number") return false;
    if (typeof data.fragment === "string" && data.fragment !== absPath) return false;
    return typeof data.remote === "string" ? data.remote : null;
  } catch {
    return false;
  }
}

// With MESSAGE_TAILNET=1 (or a remote session's tailnet hint) the server's
// note says "tailnet: pending" until Tailscale answers, usually within two
// seconds. Wait that out, so the note the agent relays carries the tailnet
// link. The browser is already open on the local URL, so nothing local waits.
async function settledNote(url: string, absPath: string): Promise<string | null | false> {
  let note = await probeServer(url, absPath);
  for (let i = 0; i < 50 && typeof note === "string" && note.includes("tailnet: pending"); i++) {
    await Bun.sleep(100);
    note = await probeServer(url, absPath);
  }
  return note;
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
  const input = await readStdin();
  const filePath = parseFilePath(input);
  // Fires on any *.fragment.md, wherever the project keeps its drafts.
  if (!filePath || !filePath.endsWith(".fragment.md")) return;

  const absPath = resolve(isAbsolute(filePath) ? filePath : join(PROJECT_DIR, filePath));

  const existing = readPreviews()[absPath];
  if (existing) {
    const note = await probeServer(existing, absPath);
    if (note !== false) {
      // A server is already live for this fragment, so a browser tab was
      // opened for it on the first serve (by serve.ts). That tab reloads
      // itself in place - do NOT relaunch or re-open anything.
      writeState(absPath, existing);
      writeNote(note);
      return;
    }
    pruneState(absPath);
  }

  if (!existsSync(SERVE_TS)) {
    clearLatest(`serve.ts not found at ${SERVE_TS}`);
    return;
  }
  const served = await spawnServer(absPath);
  if ("error" in served) {
    clearLatest(served.error);
    // The note is what the agent reads (SKILL.md, step 3): a build error there
    // tells it to fix the fragment rather than fall back blind.
    writeNote(served.error);
    return;
  }
  const url = served.url;

  writeState(absPath, url);
  const note = await settledNote(url, absPath);
  writeNote(note === false ? null : note);
}

main().catch((err) => {
  // Fail open so the hook never blocks Claude, but surface errors to stderr
  // so they show up in Claude Code's hook diagnostics - and drop the URL file,
  // which would otherwise still name an older draft.
  clearLatest(String(err));
});
