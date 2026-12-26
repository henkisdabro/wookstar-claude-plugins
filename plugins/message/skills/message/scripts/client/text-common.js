// Text helpers shared by every text dialect (scripts/client/dialects.js):
// entity decoding, display-width measurement, and the two table layouts a
// monospace-markup dialect uses - a padded grid, or stacked rows when the grid
// would be wider than a phone. Pure functions, no DOM.

// An attribute of an HTML tag, whichever way it is quoted, or "" without it.
export function attr(tag, name) {
  const m = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3]) : "";
}

export function decodeEntities(s) {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&");
}

// -- fixed-width table rendering ---------------------------------------------
// WhatsApp renders ``` blocks in a monospace font, so a table whose columns are
// padded to equal display width reads as an aligned grid. Width is measured per
// grapheme cluster, never String.length: CJK/fullwidth glyphs count 2 columns,
// emoji 2, zero-width marks 0. CJK padding deficits are filled with IDEOGRAPHIC
// SPACE (U+3000, one CJK glyph wide) so every cell in a column keeps identical
// glyph composition - the closest a space-padding scheme can get to pixel
// alignment across unknown fonts. Latin/digit/currency tables are exact.

// Widest code-block line, in display columns, that WhatsApp shows unwrapped on
// a 375pt-wide phone (iPhone 13 mini) at the default text size: a ~300pt text
// area at ~10pt per monospace glyph gives ~29, less headroom. Wider tables
// stack instead (stackTableRows). Derivation: references/whatsapp-formatting.md.
export const TABLE_WIDTH_BUDGET = 24;

export const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const EMOJI_RE = /\p{Extended_Pictographic}/u;

// -- numeric cells (this grid, and the email tables in ../numeric-columns.ts) --
// The amount itself, once any bracketed negative is written with a minus:
// optional sign, currency symbol or 3-letter code, digits with thousands
// commas and decimals, then %, k/m/b/bn or a trailing code.
function isPlainNumeric(value) {
  let t = value.replace(/^[+\-\u2212]\s*/, "");
  t = t.replace(/^(?:[A-Z]{3}\s?|[A-Z]{0,2}[$\u20ac\u00a3\u00a5\u20b9]\s?)/, "");
  t = t.replace(/^[+\-\u2212]/, "");
  t = t.replace(/\s?(?:%|[kKmMbB]n?|[A-Z]{3})$/, "");
  return /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$|^\.\d+$/.test(t);
}

// Accounting-style negatives become a value led by an ASCII minus, which goes
// before any currency symbol or code:
//   (1,200) -> -1,200   ($1,200) -> -$1,200   (12%) -> -12%
//   (AUD 1,200) and AUD (1,200) -> -AUD 1,200   (1,200) AUD -> -1,200 AUD
// Anything else (an already-signed "(-5)", "(note)") is returned unchanged.
export function toLeadingMinus(raw) {
  const t = raw.trim();
  const forms = [
    [/^([A-Z]{3})\s?\(([^()]+)\)$/, (m) => `-${m[1]} ${m[2].trim()}`],
    [/^\(([^()]+)\)\s?([A-Z]{3})$/, (m) => `-${m[1].trim()} ${m[2]}`],
    [/^\(([^()]+)\)$/, (m) => `-${m[1].trim()}`],
  ];
  for (const [re, build] of forms) {
    const m = t.match(re);
    if (!m) continue;
    const candidate = build(m);
    if (/^-[+\-\u2212]/.test(candidate) || !isPlainNumeric(candidate)) return raw;
    return raw.replace(t, candidate);
  }
  return raw;
}

// "$6,000", "AUD 1,200", "1,200 AUD", "A$90", "(1,200)", "AUD (1,200)",
// "-$1,200", "+4.5%", "$1.2m", "45k", "3.4bn". A Unicode minus (U+2212) counts.
export function isNumericCell(raw) {
  let t = toLeadingMinus(raw.replace(/\u00a0/g, " ").trim());
  if (/^\(.*\)$/.test(t)) t = t.slice(1, -1).trim();
  return isPlainNumeric(t);
}

function isWideCp(cp) {
  return (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x20000 && cp <= 0x3fffd) ||
    cp === 0x3000;
}

function cellStats(text) {
  let wide = 0, narrow = 0;
  for (const { segment } of GRAPHEMES.segment(text)) {
    const cp = segment.codePointAt(0);
    if (cp === 0xfe0f || cp === 0x200d || cp === 0x200b || (cp >= 0x0300 && cp <= 0x036f)) continue;
    if (EMOJI_RE.test(segment)) narrow += 2;
    else if (isWideCp(cp)) wide++;
    else narrow++;
  }
  return { wide, narrow };
}

export function formatTableRows(rows) {
  const ncols = Math.max(...rows.map((r) => r.length));
  const stats = rows.map((r) => r.map(cellStats));
  const wideMax = new Array(ncols).fill(0);
  const narrowMax = new Array(ncols).fill(0);
  rows.forEach((r, ri) => r.forEach((_c, i) => {
    wideMax[i] = Math.max(wideMax[i], stats[ri][i].wide);
    narrowMax[i] = Math.max(narrowMax[i], stats[ri][i].narrow);
  }));
  // right-align a column when every body cell is numeric/currency, empty cells and
  // a lone "-" aside (header included, so it sits flush over the figures)
  const body = rows.slice(1);
  const rightAlign = Array.from({ length: ncols }, (_x, i) =>
    body.length > 0 &&
    body.every((r) => i >= r.length || !r[i] || r[i] === "-" || isNumericCell(r[i])) &&
    body.some((r) => isNumericCell(r[i] || "")));
  const pad = (cell, st, i) => {
    const fill = "　".repeat(wideMax[i] - st.wide) + " ".repeat(narrowMax[i] - st.narrow);
    return rightAlign[i] ? fill + cell : cell + fill;
  };
  const EMPTY = { wide: 0, narrow: 0 };
  const lines = rows.map((r, ri) =>
    Array.from({ length: ncols }, (_x, i) => pad(r[i] || "", stats[ri][i] || EMPTY, i)).join("  ").replace(/[ 　]+$/, ""));
  if (lines.length > 1) {
    lines.splice(1, 0, wideMax.map((w, i) => "-".repeat(2 * w + narrowMax[i])).join("  "));
  }
  return lines;
}

export const lineWidth = (line) => { const { wide, narrow } = cellStats(line); return 2 * wide + narrow; };

// Too wide for a phone: one block per row, the first cell as a bold title and
// every other non-empty cell as "Header: value". Plain wrapping text, so a long
// value wraps like any message line instead of breaking a grid; nothing is cut.
export function stackTableRows(rows, bold = "*") {
  return stackedBlocks(rows).map(({ title, lines }) => {
    const t = !title ? [] : [title.startsWith(bold) && title.endsWith(bold) && title.length > 2 * bold.length ? title : bold + title + bold];
    return [...t, ...lines].join("\n");
  }).join("\n\n");
}

// The stacked rows as blocks: { title: the first cell, lines: "Header: value" }.
// A table with only a header row is one untitled block of its headers.
export function stackedBlocks(rows) {
  const [head, ...body] = rows;
  if (!body.length) return [{ title: "", lines: head.filter(Boolean) }];
  return body.map((r) => ({
    title: r[0],
    lines: r.slice(1).flatMap((v, i) => (v ? [head[i + 1] ? `${head[i + 1]}: ${v}` : v] : [])),
  }));
}

// A link as text. A label that is just the address (scheme, mailto: or a
// trailing slash aside) would print it twice, so it collapses: to the web
// address, which apps turn into a link, or to the label of a mail link.
export const bareAddress = (u) => u.replace(/^(https?:\/\/|mailto:)/i, "").replace(/\/$/, "");
export function linkText(label, href, markdown = false) {
  if (!href || label === href) return label;
  if (!label) return href;
  if (bareAddress(label) === bareAddress(href)) return /^mailto:/i.test(href) ? label : href;
  return markdown ? `[${label}](${href})` : `${label} (${href})`;
}
