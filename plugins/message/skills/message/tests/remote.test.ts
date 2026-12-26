import { test, expect, describe } from "bun:test";
import { writeFile, readFile, chmod, mkdtemp, rm } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { remoteState, remoteNote, isLoopbackHost, isAllowedHost, isAllowedOrigin, tailnetMode, tailnetNote } from "../scripts/remote";
import { parseServeArgs } from "../scripts/cli-args";
import { untilUrl, urlIn } from "./helpers";

const SERVE = join(import.meta.dir, "..", "scripts", "serve.ts");

describe("remoteState", () => {
  const local = { platform: "darwin", isWSL: false, flag: false };

  test("a local desktop is not remote", () => {
    expect(remoteState({}, local)).toBeNull();
    expect(remoteState({ DISPLAY: ":0" }, { ...local, platform: "linux" })).toBeNull();
    expect(remoteState({ WAYLAND_DISPLAY: "wayland-0" }, { ...local, platform: "linux" })).toBeNull();
  });

  test("WSL without a display is not treated as headless", () => {
    expect(remoteState({}, { platform: "linux", isWSL: true, flag: false })).toBeNull();
  });

  test("SSH variables and a display-less Linux are only suspected", () => {
    expect(remoteState({ SSH_CONNECTION: "10.0.0.2 5555 10.0.0.1 22" }, local)).toEqual({ mode: "suspected", reason: "ssh" });
    expect(remoteState({ SSH_TTY: "/dev/pts/0" }, local)).toEqual({ mode: "suspected", reason: "ssh" });
    expect(remoteState({}, { ...local, platform: "linux" })).toEqual({ mode: "suspected", reason: "headless" });
  });

  test("MESSAGE_REMOTE=1 or --remote turns remote mode on", () => {
    expect(remoteState({ MESSAGE_REMOTE: "1" }, local)).toEqual({ mode: "on", reason: "MESSAGE_REMOTE" });
    expect(remoteState({}, { ...local, flag: true })).toEqual({ mode: "on", reason: "--remote" });
  });

  test("MESSAGE_REMOTE=0 silences detection", () => {
    expect(remoteState({ MESSAGE_REMOTE: "0", SSH_TTY: "/dev/pts/0" }, local)).toBeNull();
    expect(remoteState({ MESSAGE_REMOTE: "0" }, { ...local, platform: "linux" })).toBeNull();
  });
});

describe("remoteNote", () => {
  test("carries a forwarding recipe for the port, bound to loopback on both ends", () => {
    const note = remoteNote({ mode: "on", reason: "MESSAGE_REMOTE" }, 47812);
    expect(note).toStartWith("remote-preview: on");
    expect(note).toContain("ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:47812:127.0.0.1:47812 <ssh-host>");
    expect(note).toContain("No browser was opened");
  });

  test("a suspected session says the browser launch was still attempted", () => {
    const note = remoteNote({ mode: "suspected", reason: "ssh" }, 5000);
    expect(note).toStartWith("remote-preview: suspected (ssh)");
    expect(note).toContain("MESSAGE_REMOTE=1");
    expect(note).not.toContain("No browser was opened");
  });
});

describe("loopback checks", () => {
  test("Host must be loopback, on any port", () => {
    for (const h of ["127.0.0.1:5000", "localhost:5000", "localhost", "[::1]:5000", "LOCALHOST:1"]) expect(isLoopbackHost(h)).toBe(true);
    for (const h of [null, "", "evil.example", "127.0.0.1.evil.example:5000", "10.0.0.5:5000"]) expect(isLoopbackHost(h)).toBe(false);
  });

  test("Origin may be absent (non-browser client) or loopback, nothing else", () => {
    expect(isAllowedOrigin(null)).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:5000")).toBe(true);
    expect(isAllowedOrigin("http://localhost:9999")).toBe(true);
    expect(isAllowedOrigin("https://evil.example")).toBe(false);
    expect(isAllowedOrigin("null")).toBe(false);
  });
});

describe("tailnet", () => {
  const NODE = "box.tail1234.ts.net";

  test("MESSAGE_TAILNET: 1 publishes, 0 is off, unset only hints", () => {
    expect(tailnetMode({ MESSAGE_TAILNET: "1" })).toBe("on");
    expect(tailnetMode({ MESSAGE_TAILNET: "0" })).toBe("off");
    expect(tailnetMode({})).toBe("hint");
  });

  test("the node's tailnet name is accepted as Host and Origin only once published", () => {
    expect(isAllowedHost(`${NODE}:5000`)).toBe(false);
    expect(isAllowedHost(`${NODE}:5000`, NODE)).toBe(true);
    expect(isAllowedHost(`BOX.tail1234.ts.net`, NODE)).toBe(true);
    expect(isAllowedHost(`other.tail1234.ts.net:5000`, NODE)).toBe(false);
    expect(isAllowedHost(`${NODE}.evil.example`, NODE)).toBe(false);
    expect(isAllowedHost("127.0.0.1:5000", NODE)).toBe(true);
    expect(isAllowedOrigin(`https://${NODE}:5000`)).toBe(false);
    expect(isAllowedOrigin(`https://${NODE}:5000`, NODE)).toBe(true);
    expect(isAllowedOrigin("https://evil.example", NODE)).toBe(false);
  });

  test("notes", () => {
    expect(tailnetNote({ phase: "pending" }, 5000)).toBe("tailnet: pending");
    expect(tailnetNote({ phase: "ready", url: `https://${NODE}:5000/` }, 5000)).toStartWith(`tailnet: https://${NODE}:5000/\n`);
    expect(tailnetNote({ phase: "failed", reason: "no" }, 5000)).toBe("tailnet: failed - no");
    const hint = tailnetNote({ phase: "available", name: NODE }, 5000);
    expect(hint).toContain("MESSAGE_TAILNET=1");
    expect(hint).toContain(`https://${NODE}:5000/`);
  });
});

test("--remote parses, and is off by default", () => {
  expect(parseServeArgs(["d.fragment.md"]).remote).toBe(false);
  expect(parseServeArgs(["d.fragment.md", "--remote"]).remote).toBe(true);
});

// -- the running server -------------------------------------------------------

async function startServer(env: Record<string, string>, extraArgs: string[] = []) {
  const dir = await mkdtemp(join(tmpdir(), "msg-remote-"));
  const path = join(dir, "r.fragment.md");
  await writeFile(path, "---\nto: a@example.com\nsubject: Remote\n---\n\nBody\n", "utf-8");
  // A clean slate: no inherited SSH variables, and a display on Linux so the
  // test machine itself (CI is headless) does not look remote.
  const base: Record<string, string> = { ...(process.env as Record<string, string>), DISPLAY: ":0" };
  for (const k of ["SSH_CONNECTION", "SSH_TTY", "SSH_CLIENT", "MESSAGE_REMOTE", "MESSAGE_TAILNET"]) delete base[k];
  base.MESSAGE_TAILSCALE_BIN = "";   // no CLI, unless a test passes a stand-in
  const proc = Bun.spawn([process.execPath, "run", SERVE, path, "--no-open", ...extraArgs], {
    env: { ...base, ...env }, stdout: "pipe", stderr: "ignore",
  });
  const out = await untilUrl(proc);
  const reader = proc.stdout.getReader();
  await Bun.sleep(150); // anything printed after the URL
  const url = urlIn(out);
  const stop = async () => { proc.kill(); await rm(dir, { recursive: true, force: true }); };
  const rest = async () => {
    const more = await Promise.race([reader.read(), Bun.sleep(100).then(() => ({ value: undefined }))]);
    return out + (more.value ? new TextDecoder().decode(more.value) : "");
  };
  return { url, out: await rest(), stop, proc };
}

const postOpen = (base: string, form: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(base + "open", { method: "POST", body: new URLSearchParams(form), headers });

// A stand-in for the Tailscale CLI: logs its arguments, answers `status`, and
// runs `serve` as given. Resolves to its path and its log.
async function fakeTailscale(serve: string) {
  const dir = await mkdtemp(join(tmpdir(), "msg-ts-"));
  const bin = join(dir, "tailscale");
  await writeFile(bin, `#!/bin/sh
echo "$$ $*" >> "${dir}/log"
case "$1" in
  status) echo '{"BackendState":"Running","Self":{"DNSName":"box.tail1234.ts.net."}}' ;;
  serve) ${serve} ;;
esac
`);
  await chmod(bin, 0o755);
  return { bin, calls: async () => (await readFile(join(dir, "log"), "utf8")).trim().split("\n") };
}
const SERVES = `echo "Available within your tailnet:"; echo; echo "https://box.tail1234.ts.net:\${2#--https=}/"; exec sleep 60`;

// The remote note once Tailscale has answered.
async function settledNote(url: string): Promise<string> {
  for (let i = 0; i < 80; i++) {
    const { remote } = (await (await fetch(url + "check-modified")).json()) as { remote: string | null };
    if (remote && !remote.includes("pending")) return remote;
    await Bun.sleep(100);
  }
  throw new Error("the tailnet note stayed pending");
}

describe.skipIf(process.platform === "win32")("serve.ts on a tailnet", () => {
  test("MESSAGE_TAILNET=1 publishes under the node's name, and stops with the server", async () => {
    const ts = await fakeTailscale(SERVES);
    const s = await startServer({ MESSAGE_TAILNET: "1", MESSAGE_TAILSCALE_BIN: ts.bin }, ["--timeout", "1"]);
    try {
      const port = new URL(s.url).port;
      expect(await settledNote(s.url)).toStartWith(`tailnet: https://box.tail1234.ts.net:${port}/\n`);
      const page = await fetch(s.url, { headers: { Host: `box.tail1234.ts.net:${port}` } });
      expect(page.status).toBe(200);
      // A viewer on another device opens links there, not on this machine.
      expect(await page.text()).toContain("window.__MESSAGE_REMOTE=1");
      const pid = Number((await ts.calls()).find((c) => c.includes(" serve "))!.split(" ")[0]);
      expect(() => process.kill(pid, 0)).not.toThrow();
      await s.proc.exited;   // idles out
      await Bun.sleep(100);
      expect(() => process.kill(pid, 0)).toThrow();
    } finally { await s.stop(); }
  }, 15000);

  test("a session that only looks remote is told about Tailscale, never published", async () => {
    const ts = await fakeTailscale(SERVES);
    const s = await startServer({ SSH_TTY: "/dev/pts/0", MESSAGE_TAILSCALE_BIN: ts.bin });
    try {
      expect(await settledNote(s.url)).toContain("tailnet: available");
      expect((await ts.calls()).map((c) => c.replace(/^\d+ /, ""))).toEqual(["status --json"]);
    } finally { await s.stop(); }
  }, 15000);

  // Without HTTPS on the tailnet, `serve` prints a link that enables it, then
  // waits for the user or exits.
  for (const [how, then] of [["waits", "exec sleep 60"], ["exits", "exit 0"]]) {
    test(`a tailnet without HTTPS gets the link that enables it (serve ${how})`, async () => {
      const ts = await fakeTailscale(`echo "Serve is not enabled on your tailnet."; echo "         https://login.example.com/f/serve?node=n1"; ${then}`);
      const s = await startServer({ MESSAGE_TAILNET: "1", MESSAGE_TAILSCALE_BIN: ts.bin });
      try {
        expect(await settledNote(s.url)).toBe(
          "tailnet: failed - HTTPS is not enabled on this tailnet, enable it at https://login.example.com/f/serve?node=n1");
      } finally { await s.stop(); }
    }, 15000);
  }
});

describe("serve.ts", () => {
  test("default: prints the path and the URL and nothing else; no remote note", async () => {
    const s = await startServer({});
    try {
      expect(s.out.trim().split("\n").length).toBe(2);
      const data = (await (await fetch(s.url + "check-modified")).json()) as { remote: unknown };
      expect(data.remote).toBeNull();
      expect(await (await fetch(s.url)).text()).not.toContain("window.__MESSAGE_REMOTE=1");
    } finally { await s.stop(); }
  }, 15000);

  test("suspected: the note is printed and reported, behaviour is unchanged", async () => {
    const s = await startServer({ SSH_CONNECTION: "10.0.0.2 5555 10.0.0.1 22" });
    try {
      expect(s.out).toContain("remote-preview: suspected (ssh)");
      const data = (await (await fetch(s.url + "check-modified")).json()) as { remote: string };
      expect(data.remote).toContain(`-L 127.0.0.1:${new URL(s.url).port}:127.0.0.1:${new URL(s.url).port}`);
      expect(await (await fetch(s.url)).text()).not.toContain("window.__MESSAGE_REMOTE=1");
      // /open still reaches the allowlist (400 for a URL that is not on it).
      expect((await postOpen(s.url, { url: "https://example.com/" })).status).toBe(400);
    } finally { await s.stop(); }
  }, 15000);

  test("MESSAGE_REMOTE=1: /open declines and the page opens links itself", async () => {
    const s = await startServer({ MESSAGE_REMOTE: "1" });
    try {
      expect(s.out).toContain("remote-preview: on");
      const open = await postOpen(s.url, { url: "https://mail.google.com/mail/?view=cm" });
      expect(open.status).toBe(403);
      expect(await (await fetch(s.url)).text()).toContain("window.__MESSAGE_REMOTE=1");
    } finally { await s.stop(); }
  }, 15000);

  test("--remote does the same as the variable", async () => {
    const s = await startServer({}, ["--remote"]);
    try {
      expect(s.out).toContain("remote-preview: on");
    } finally { await s.stop(); }
  }, 15000);

  test("MESSAGE_TAILNET=1 without Tailscale: the local URL is unchanged and the note says why", async () => {
    const s = await startServer({ MESSAGE_TAILNET: "1" });
    try {
      expect(s.out).toContain("tailnet: pending");
      expect(await settledNote(s.url)).toBe("tailnet: failed - the tailscale CLI is not installed here");
      expect(await (await fetch(s.url)).text()).not.toContain("window.__MESSAGE_REMOTE=1");
    } finally { await s.stop(); }
  }, 15000);

  test("a post of 20,000 characters reaches the allowlist of /open", async () => {
    const s = await startServer({ MESSAGE_REMOTE: "0" });
    try {
      expect((await postOpen(s.url, { url: "https://example.com/?text=" + "a".repeat(20_000) })).status).toBe(400);
    } finally { await s.stop(); }
  }, 15000);

  const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal)?.address;
  test.skipIf(!lan)("listens on this machine only, not on its network address", async () => {
    const s = await startServer({});
    try {
      const port = new URL(s.url).port;
      await expect(fetch(`http://${lan}:${port}/`, { headers: { Host: `127.0.0.1:${port}` } })).rejects.toThrow();
    } finally { await s.stop(); }
  }, 15000);

  test("a non-loopback Host is refused (DNS rebinding)", async () => {
    const s = await startServer({});
    try {
      expect((await fetch(s.url, { headers: { Host: "evil.example" } })).status).toBe(403);
      expect((await fetch(s.url + "check-modified", { headers: { Host: "evil.example" } })).status).toBe(403);
    } finally { await s.stop(); }
  }, 15000);

  test("/open and the WebSocket refuse another site's Origin", async () => {
    const s = await startServer({});
    try {
      const target = { url: "https://example.com/" };
      expect((await postOpen(s.url, target, { Origin: "https://evil.example" })).status).toBe(403);
      // The page's own origin passes the check and reaches the allowlist,
      // which covers the web version offered beside an app link too.
      const own = { Origin: s.url.slice(0, -1) };
      expect((await postOpen(s.url, target, own)).status).toBe(400);
      expect((await postOpen(s.url, { url: "slack://open", web: "https://evil.example/" }, own)).status).toBe(400);
      const ws = await fetch(s.url + "ws", { headers: { Origin: "https://evil.example", Upgrade: "websocket", Connection: "Upgrade" } });
      expect(ws.status).toBe(403);
    } finally { await s.stop(); }
  }, 15000);
});
