// marked is vendored (MIT, vendor/marked.LICENSE) so a fresh install needs no
// `bun install`: no network, no proxy, no writable plugin cache.
import { marked } from "./vendor/marked.esm.js";
import type { FragmentMeta } from "./types";
import { DESTINATIONS, EMAIL_CHANNELS, TIER_IDS, resolveChannel, destinationById } from "./client/destinations.js";
import { decodeEntities } from "./client/text-common.js";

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
  if (!path.endsWith(".fragment.md")) throw new Error("Fragment must be .fragment.md");
  const content = await Bun.file(path).text();
  let meta: Record<string, string> = {};
  let body = content;

  if (content.startsWith("---")) {
    const parts = content.split(/\r?\n---\r?\n/);
    if (parts.length >= 2) {
      meta = parseFrontmatter(parts[0].replace(/^---\r?\n?/, "").trim());
      body = parts.slice(1).join("\n---\n").trim();
    }
  }

  // GFM renders ~~text~~ as <del> and leaves ~~ alone inside code.
  const bodyHtml = marked.parse(body, { async: false }) as string;

  // `channel:` accepts an alias (twitter, plaintext); store the canonical id.
  // An unknown value is kept as written so validateFragment can name it.
  if (meta.channel) meta.channel = resolveChannel(meta.channel) ?? meta.channel;
  if (meta.tier) meta.tier = meta.tier.toLowerCase();

  return { meta: meta as unknown as FragmentMeta, bodyHtml };
}

// The keys the build reads; any other key is the author's own.
const KNOWN_KEYS = ["to", "subject", "cc", "bcc", "title", "channel", "tier"];

// One `key: value` per line. Not a full YAML parser on purpose: a subject such
// as `Re: Q3 plan` is invalid YAML and must work. A known key whose value is a
// list or runs over several lines is an error, so no recipient is dropped.
function parseFrontmatter(text: string): Record<string, string> {
  const meta: Record<string, string> = {};
  let key = "";
  for (const line of text.split(/\r?\n/)) {
    if (/^(\s+\S|-\s)/.test(line)) {   // continues the key above: a list item or a text block
      if (KNOWN_KEYS.includes(key)) throw new Error(oneLine(key));
      continue;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    key = line.slice(0, colon).trim().toLowerCase();
    meta[key] = unquote(line.slice(colon + 1).trim());
    if (["to", "cc", "bcc"].includes(key) && /^\[.*\]$/.test(meta[key])) throw new Error(oneLine(key));
  }
  return meta;
}

const oneLine = (key: string) => `Write \`${key}\` on one line` +
  (["to", "cc", "bcc"].includes(key) ? `, separated by commas: ${key}: a@example.com, b@example.com` : "");

// A value quoted as a whole, as YAML wants for one holding a colon. Quotes
// around part of it ("Last, First" <addr>) stay.
function unquote(value: string): string {
  const double = value.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (double) return double[1].replace(/\\(["\\])/g, "$1");
  const single = value.match(/^'((?:[^']|'')*)'$/);
  return single ? single[1].replace(/''/g, "'") : value;
}

// Every element name a browser knows, old ones included. Any other <word> is
// read as an unknown tag and vanishes from the page and from every copy.
const HTML_TAGS = new Set(("a abbr acronym address area article aside audio b base bdi bdo big blockquote body br button canvas caption " +
  "center cite code col colgroup data datalist dd del details dfn dialog dir div dl dt em embed fieldset figcaption figure font footer " +
  "form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark " +
  "marquee math menu meta meter nav nobr noframes noscript object ol optgroup option output p param picture pre progress q rp rt ruby " +
  "s samp script search section select slot small source span strike strong style sub summary sup svg table tbody td template textarea " +
  "tfoot th thead time title tr track tt u ul var video wbr").split(" "));
// Elements that swallow the rest of the page when they are not closed.
const SWALLOWING = ["script", "style", "title", "textarea", "iframe", "noframes", "noscript", "select", "template"];

// Text in angle brackets that HTML would hide: `<name>`, or `<title>` in a sentence.
function hiddenText(html: string): string[] {
  const outside = html.replace(/<!--[\s\S]*?-->/g, "");
  if (outside.includes("<!--")) return ["<!--"];
  const count = (re: RegExp) => outside.match(re)?.length ?? 0;
  const open = SWALLOWING.filter((n) => count(new RegExp(`<${n}\\b`, "gi")) > count(new RegExp(`</${n}\\b`, "gi")));
  const tags = outside.replace(/<(script|style|svg|math)\b[\s\S]*?<\/\1\s*>/gi, "").matchAll(/<([a-z][^\s/>]*)/gi);
  // A name with a colon is markup too (Word's <o:p>).
  const unknown = [...tags].map((m) => m[1]).filter((n) => !n.includes(":") && !HTML_TAGS.has(n.toLowerCase()));
  return [...new Set([...open, ...unknown])].map((n) => `<${n}>`);
}

export function validateFragment(meta: FragmentMeta, body: string): string[] {
  const errors: string[] = [];
  // A fragment without `channel` is an email; a non-email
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
  for (const tag of hiddenText(body)) {
    errors.push(`${tag} in the body reads as HTML and would vanish - put it in backticks, or write \\${tag}`);
  }
  // marked reads ![alt](path) with a space in the path as plain text.
  const outsideCode = body.replace(/<(pre|code)\b[\s\S]*?<\/\1>/g, "");
  for (const m of outsideCode.matchAll(/!\[[^\]]*\]\(([^)<]*\s[^)<]*)\)/g)) {
    const path = decodeEntities(m[1]);
    errors.push(`Image path with a space: ${path} - put it in angle brackets: ![alt](<${path}>)`);
  }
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
