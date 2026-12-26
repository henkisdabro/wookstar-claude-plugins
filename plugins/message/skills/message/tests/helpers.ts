import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Subprocess } from "bun";
import { parseFragment } from "../scripts/parse";

// Run a Markdown body through the real fragment parser and return marked's
// HTML - the exact input every payload is built from.
export async function fragmentHtml(body: string, frontmatter = "to: a@example.com\nsubject: Test"): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "msg-frag-"));
  const path = join(dir, "f.fragment.md");
  await writeFile(path, `---\n${frontmatter}\n---\n\n${body}\n`, "utf-8");
  try {
    return (await parseFragment(path)).bodyHtml;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The output of a serve.ts just spawned with stdout: "pipe", up to and with the
// line that holds its URL. Fails rather than waits when the server ends without one.
export async function untilUrl(proc: Subprocess<"ignore" | undefined, "pipe", any>): Promise<string> {
  const reader = proc.stdout.getReader();
  const text = new TextDecoder();
  let out = "";
  const timer = setTimeout(() => proc.kill(), 10_000);
  while (!/http:\/\/\S+\n/.test(out)) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`serve.ts gave no URL: ${out}`);
    out += text.decode(value, { stream: true });
  }
  clearTimeout(timer);
  reader.releaseLock();
  return out;
}

export const urlIn = (out: string): string => out.match(/http:\/\/\S+/)![0];
