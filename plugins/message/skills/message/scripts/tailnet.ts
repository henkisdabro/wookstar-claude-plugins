// Publish the preview on the user's tailnet with a foreground `tailscale
// serve`: https://<this node>.<tailnet>.ts.net:PORT -> http://127.0.0.1:PORT.
// The mapping lives only as long as that child process, which serve.ts stops
// on shutdown. Tailnet-only: Funnel is never touched.
//
// serve.ts calls this after it has printed the local URL, so the local
// preview never waits on Tailscale.

import { existsSync } from "node:fs";
import type { Subprocess } from "bun";
import type { TailnetState } from "./remote";

const SERVE_WAIT_MS = 4000;   // under the 5 s the hook waits for a final note
const MAC_CLI = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";

export interface Tailnet {
  state: TailnetState;
  host: string | null;          // the Host to accept once published
  proc: Subprocess | null;      // the `tailscale serve` child to stop
}

// MESSAGE_TAILSCALE_BIN names the CLI outright (empty: none), for machines
// where it sits off PATH - and for tests, since Tailscale.app's CLI is found by
// its fixed path whatever PATH says.
function tailscaleBin(): string | null {
  const named = process.env.MESSAGE_TAILSCALE_BIN;
  if (named !== undefined) return named && existsSync(named) ? named : null;
  // On macOS, the app's own binary first: the `tailscale` on PATH is usually a
  // shell wrapper that runs it without exec, so stopping the wrapper would
  // orphan the real `serve`, which keeps the port's listener.
  if (process.platform === "darwin" && existsSync(MAC_CLI)) return MAC_CLI;
  return Bun.which("tailscale");
}

// This node's MagicDNS name, or null when Tailscale is not running.
async function nodeName(bin: string): Promise<string | null> {
  try {
    const proc = Bun.spawn([bin, "status", "--json"], { stdout: "pipe", stderr: "ignore", timeout: 5000 });
    const status = JSON.parse(await new Response(proc.stdout).text());
    if (status.BackendState !== "Running") return null;
    return String(status.Self?.DNSName ?? "").replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

// publish=false only looks, for the hint. publish=true maps the port.
export async function startTailnet(port: number, publish: boolean, isWSL: boolean): Promise<Tailnet | null> {
  const failed = (reason: string): Tailnet => ({ state: { phase: "failed", reason }, host: null, proc: null });
  const bin = tailscaleBin();
  if (!bin) return publish ? failed("the tailscale CLI is not installed here") : null;
  const name = await nodeName(bin);
  if (!name) return publish ? failed("Tailscale is not running here") : null;
  if (!publish) return { state: { phase: "available", name }, host: null, proc: null };

  // A Linux node whose tailscaled has no operator set, or that already serves
  // a folder, refuses serve changes from a normal user; passwordless sudo is
  // the second try. WSL drives the Windows client, where sudo means nothing.
  const serve = [bin, "serve", `--https=${port}`, `http://127.0.0.1:${port}`];
  const attempts = [serve];
  if (process.platform === "linux" && !isWSL && process.getuid?.() !== 0 && Bun.which("sudo")) {
    attempts.push(["sudo", "-n", ...serve]);
  }
  let reason = "tailscale serve exited";
  for (const cmd of attempts) {
    // Two refusals are worth another try. "Another client is changing the
    // serve config" is a second preview starting at the same moment. "Listener
    // already exists": this process owns 127.0.0.1:port, so a tailnet listener
    // on that port is a stale one of ours - the foreground serve of a server
    // killed outright outlives it - and is stopped first.
    for (let tries = 0; tries < 4; tries++) {
      const proc = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
      let out = "";
      let exited = false;
      const drained = (async () => {
        const text = new TextDecoder();
        for await (const chunk of proc.stdout) out += text.decode(chunk, { stream: true });
      })().catch(() => {});
      proc.exited.then(() => { exited = true; });
      // It prints the served address once it serves. On a tailnet without HTTPS
      // it prints a link to enable that instead, then waits for the user or exits.
      const address = `https://${name}`;
      const enableLink = () => out.match(/https:\/\/\S+/g)?.find((u) => !u.startsWith(address));
      for (let waited = 0; waited < SERVE_WAIT_MS && !exited && !out.includes(address) && !enableLink(); waited += 50) await Bun.sleep(50);
      if (exited) await drained;
      const link = enableLink();
      if (link) {
        proc.kill();
        return failed(`HTTPS is not enabled on this tailnet, enable it at ${link}`);
      }
      if (!exited) {
        if (out.includes(address)) return { state: { phase: "ready", url: `${address}:${port}/` }, host: name, proc };
        proc.kill();
        return failed("tailscale serve did not confirm the address");
      }
      const err = (await new Response(proc.stderr).text()).trim().split("\n")[0];
      if (err) reason = err;
      if (/listener already exists/.test(err) && Bun.which("pkill")) {
        await Bun.spawn(["pkill", "-f", `serve --https=${port} http://127.0.0.1:${port}`], { stdin: "ignore", stdout: "ignore", stderr: "ignore" }).exited;
      } else if (!/another client is changing/i.test(err)) break;
      await Bun.sleep(300 + Math.random() * 700);
    }
  }
  return failed(reason);
}
