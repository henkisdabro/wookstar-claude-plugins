// marked is vendored (MIT, vendor/marked.LICENSE) so a fresh install needs no
// `bun install`: no network, no proxy, no writable plugin cache.
import { marked } from "./vendor/marked.esm.js";
import type { FragmentMeta } from "./types";
import { DESTINATIONS, EMAIL_CHANNELS, TIER_IDS, resolveChannel, destinationById } from "./client/destinations.js";

// breaks: true - a single newline inside a paragraph is a real line break
// (<br>), matching how people write emails ("Best,\nAlex" stays two lines).
// With the default (false) marked leaves a literal \n that HTML renders as a
// space, silently joining sign-offs onto one line.
marked.setOptions({ gfm: true, breaks: true });

export interface ParsedFragment {
  meta: FragmentMeta;
  bodyHtml: string;
}

export async function parseFragment(path: string): Promise<ParsedFragment> {
  const file = Bun.file(path);
  const content = await file.text();

  if (path.endsWith(".fragment.md")) {
    return parseMarkdownFragment(content);
  }
  if (path.endsWith(".fragment.html")) {
    return parseLegacyHtmlFragment(content);
  }
  throw new Error("Fragment must be .fragment.md or .fragment.html");
}

function parseMarkdownFragment(content: string): ParsedFragment {
  const meta: Record<string, string> = {};
  let body = content;

  if (content.startsWith("---")) {
    const parts = content.split(/\r?\n---\r?\n/);
    if (parts.length >= 2) {
      const fm = parts[0].replace(/^---\r?\n?/, "").trim();
      body = parts.slice(1).join("\n---\n").trim();
      for (const line of fm.split(/\r?\n/)) {
        const trimmed = line.trim();
        const colonIdx = trimmed.indexOf(":");
        if (colonIdx > 0) {
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).trim();
          meta[key] = value;
        }
      }
    }
  }

  // marked's GFM already renders ~~text~~ as <del>. A manual pre-pass also
  // rewrote ~~ inside inline code / fenced blocks, corrupting them - so let GFM
  // do it (verified: `a~~2` stays a literal code span).
  const bodyHtml = marked.parse(body, { async: false }) as string;

  // `channel:` accepts an alias (twitter, plaintext); store the canonical id.
  // An unknown value is kept as written so validateFragment can name it.
  if (meta.channel) meta.channel = resolveChannel(meta.channel) ?? meta.channel;
  if (meta.tier) meta.tier = meta.tier.toLowerCase();

  return { meta: meta as FragmentMeta, bodyHtml };
}

function parseLegacyHtmlFragment(content: string): ParsedFragment {
  const meta: Record<string, string> = {};
  const metaRe = /<meta\s+name="([^"]+)"\s+content="([^"]*)"\s*\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRe.exec(content)) !== null) {
    meta[m[1]] = m[2];
  }

  const bodyMatch = content.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!bodyMatch) {
    throw new Error("No <body> tags found in fragment");
  }
  return { meta: meta as FragmentMeta, bodyHtml: bodyMatch[1].trim() };
}

export function validateFragment(meta: FragmentMeta, body: string): string[] {
  const errors: string[] = [];
  // A fragment without `channel` is an email, exactly as before; a non-email
  // channel (a post, a chat message) needs no recipient or subject.
  const channel = meta.channel;
  if (channel && !destinationById(channel)) {
    errors.push(`Unknown channel: ${channel} (valid: ${DESTINATIONS.map((d) => d.id).join(", ")})`);
  }
  if (meta.tier && !TIER_IDS.includes(meta.tier)) {
    errors.push(`Unknown tier: ${meta.tier} (valid: ${TIER_IDS.join(", ")})`);
  }
  if (!channel || EMAIL_CHANNELS.includes(channel)) {
    if (!meta.to) errors.push("Missing required field: to");
    if (!meta.subject) errors.push("Missing required field: subject");
  }
  if (!body.trim()) errors.push("Empty body content");
  // House style: no em/en dashes in user-facing copy - use " - " instead.
  // Matches the real code points and the Windows-1252 mojibake byte-forms
  // (U+2014 as bytes E2 80 94 misread as Latin-1 -> â).
  const dash = /[\u2013\u2014]|\u00e2\u0080[\u0093\u0094]/;
  for (const [name, val] of [["subject", meta.subject], ["body", body]] as const) {
    if (val && dash.test(val)) {
      errors.push(`Em/en dash in ${name} - replace with " - "`);
    }
  }
  return errors;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
