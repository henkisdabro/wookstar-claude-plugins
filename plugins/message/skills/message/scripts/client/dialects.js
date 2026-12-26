// One converter for every text destination: it walks marked's HTML output (no
// second Markdown parser) and writes it in a dialect described by a spec in
// DIALECTS. WhatsApp, Slack, Telegram, Discord, Reddit, generic Markdown and
// plain text are all specs; adding a dialect is one entry. Which markup each
// platform really converts is recorded in references/destinations.md - an
// element a platform cannot type falls back to plain text, never to Unicode
// look-alikes.
import { attr, bareAddress, decodeEntities, formatTableRows, stackTableRows, linkText, lineWidth, TABLE_WIDTH_BUDGET } from "./text-common.js";

// Spec fields:
//   name      - how the preview describes the paste ("plain text", "Markdown")
//   bold/italic/strike/code/underline - [open, close] markers, or null for plain
//   wordBound - markers only format at a word boundary (WhatsApp, Telegram), so a
//               span inside a word (un**bold**ed) is written plain, never as
//               literal asterisks
//   flatNest  - nested markers do not combine (Telegram): only the outermost
//               format is written, and the inner ones as plain text
//   heading   - "bold" (a bold line), "hash" (# marks, up to maxHeading), "plain"
//   link      - "paren" for "text (url)", "markdown" for [text](url)
//   nest      - nested list indent: a number of spaces per level, or "marker"
//               (the parent item's marker width, as CommonMark wants)
//   quote     - true to prefix each quoted line with "> "
//   codeBlock - "fence", "fence-lang" (keeps the language), "indent" (4 spaces), "plain"
//   codeFlush - code blocks sit against their neighbours with no blank line
//   table     - "dash" (cells joined " - "), "gfm" (pipe table), or a number:
//               the grid width budget, past which rows are stacked
//   hardBreak - what a line break inside a paragraph becomes
//   cellBreak - what a line break inside a table cell becomes (default: a space)
//   escape    - backslash-escape literal characters the target would read as Markdown
//   hr        - what a horizontal rule becomes ("" drops it)
const B2 = ["**", "**"];
export const DIALECTS = {
  plain: {
    name: "plain text",
    bold: null, italic: null, strike: null, code: null, underline: null,
    heading: "plain", link: "paren", nest: 2, quote: false, codeBlock: "plain",
    codeFlush: false, table: "dash", hardBreak: "\n", hr: "",
  },
  whatsapp: {
    name: "WhatsApp formatting",
    bold: ["*", "*"], italic: ["_", "_"], strike: ["~", "~"], code: ["`", "`"], underline: null,
    wordBound: true,
    heading: "bold", link: "paren", nest: 2, quote: true, codeBlock: "fence",
    codeFlush: true, table: TABLE_WIDTH_BUDGET, hardBreak: "\n", hr: "---",
  },
  // Pasted text is read as Markdown (**bold**, *italic*, ~~strike~~, also inside
  // a word), not the *bold* mrkdwn Slack converts as you type (tested 2026-11-16).
  slack: {
    name: "Slack formatting",
    bold: B2, italic: ["*", "*"], strike: ["~~", "~~"], code: ["`", "`"], underline: null,
    heading: "bold", link: "paren", nest: 2, quote: true, codeBlock: "fence",
    codeFlush: false, table: 60, hardBreak: "\n", hr: "",
  },
  // Pasted Markdown formats single spans only at a word edge, never nested,
  // and [text](url) stays literal (tested 2026-11-16).
  telegram: {
    name: "Telegram formatting",
    bold: B2, italic: ["__", "__"], strike: ["~~", "~~"], code: ["`", "`"], underline: null,
    wordBound: true, flatNest: true,
    heading: "bold", link: "paren", nest: 2, quote: false, codeBlock: "fence",
    codeFlush: false, table: TABLE_WIDTH_BUDGET, hardBreak: "\n", hr: "",
  },
  discord: {
    name: "Discord formatting",
    bold: B2, italic: ["*", "*"], strike: ["~~", "~~"], code: ["`", "`"], underline: ["__", "__"],
    heading: "hash", maxHeading: 3, link: "markdown", nest: 2, quote: true, codeBlock: "fence-lang",
    codeFlush: false, table: TABLE_WIDTH_BUDGET, hardBreak: "\n", hr: "",
  },
  reddit: {
    name: "Reddit Markdown",
    bold: B2, italic: ["*", "*"], strike: ["~~", "~~"], code: ["`", "`"], underline: null,
    escape: true,
    heading: "hash", maxHeading: 6, link: "markdown", nest: 4, quote: true, codeBlock: "indent",
    codeFlush: false, table: "gfm", hardBreak: "  \n", hr: "---",
  },
  markdown: {
    name: "Markdown",
    bold: B2, italic: ["*", "*"], strike: ["~~", "~~"], code: ["`", "`"], underline: null,
    escape: true,
    heading: "hash", maxHeading: 6, link: "markdown", nest: "marker", quote: true, codeBlock: "fence-lang",
    codeFlush: false, table: "gfm", hardBreak: "  \n", cellBreak: "<br>", hr: "---",
  },
};

// -- tag tree -----------------------------------------------------------------
const VOID_TAGS = /^(br|hr|img|input|meta|link|wbr|col|source)$/;
const BLOCK_TAGS = /^(p|h[1-6]|ul|ol|li|blockquote|pre|table|thead|tbody|tfoot|tr|hr|div|section|article|header|footer|aside|nav|figure|figcaption|details|summary|dl|dt|dd|center)$/;

// Tolerant tree builder: a stray close tag is ignored, an unclosed element is
// closed by its parent's close tag. Comments, <script> and <style> are dropped.
function parseTree(html) {
  const root = { name: "#root", children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) { top.children.push({ text: m[5] }); continue; }
    if (!m[3]) continue;
    const name = m[3].toLowerCase();
    if (m[2]) {
      const i = stack.findLastIndex((n) => n.name === name);
      if (i > 0) stack.length = i;
      continue;
    }
    const node = { name, tag: m[0], children: [] };
    top.children.push(node);
    if (!VOID_TAGS.test(name) && !m[4].endsWith("/")) stack.push(node);
  }
  return root;
}

const textOf = (node) => node.text !== undefined ? node.text : node.children.map(textOf).join("");
const BR = { name: "br", children: [] };
const LIST = /^(ul|ol)$/;
const WORD = /[\p{L}\p{N}]/u;

// Literal text for a Markdown target: a backslash before each character that
// could format where it stands, and none where it cannot (snake_case, 2 * 3).
function escapeMarkdown(s, before, after) {
  const at = (i) => (i < 0 ? before.slice(-1) : i < s.length ? s[i] : after.charAt(0));
  const blank = (c) => !c || /\s/.test(c);
  return s.replace(/[\\`*_~<[&]/g, (c, i) => {
    const prev = at(i - 1), next = at(i + 1), rest = s.slice(i);
    const formats = {
      "\\": () => !next || /[!-/:-@[-`{-~]/.test(next),
      "`": () => true,
      "*": () => !(blank(prev) && blank(next)),
      "_": () => !(blank(prev) && blank(next)) && !(WORD.test(prev) && WORD.test(next)),
      "~": () => !blank(prev),   // an opening ~ formats nothing without its closing one
      "<": () => /[a-z/!?]/i.test(next),
      "[": () => /^\[[^\]]*\][([]/.test(rest),
      "&": () => /^&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i.test(rest),
    };
    return formats[c]() ? "\\" + c : c;
  });
}

// The same for a line that would start a heading, list or quote.
const escapeLineStarts = (s) => s
  .replace(/^(#{1,6}(?=\s|$)|[-+*](?=\s|$)|>)/gm, "\\$1")
  .replace(/^(\d{1,9})([.)])(?=\s|$)/gm, "$1\\$2");

// -- rendering ----------------------------------------------------------------
function makeRenderer(spec) {
  const wrap = (marks, s) => marks && s.trim() ? marks[0] + s + marks[1] : s;

  // Inline content: <br> is a hard break, source newlines are spaces (marked
  // emits a <br> for every kept break), unknown tags reduce to their text.
  // bare: no markers at all, for text that goes inside a code fence.
  function inline(nodes, bare = false) {
    // before/after: the characters either side of n in the rendered line, so a
    // wordBound dialect can tell a span inside a word from one at its edge.
    // marked: an enclosing span already wrote markers (for flatNest).
    const walk = (n, before = "", after = "", marked = false) => {
      if (n.text !== undefined) {
        const text = decodeEntities(n.text.replace(/\n/g, " "));
        return spec.escape ? escapeMarkdown(text, before, after) : text;
      }
      const kids = n.children;
      const inner = (m = false) => {
        const texts = kids.map(textOf);
        return kids.map((c, i) => walk(c, (i && texts[i - 1].slice(-1)) || before,
          (i < kids.length - 1 && texts[i + 1].charAt(0)) || after, marked || m)).join("");
      };
      const markersFor = (m) => (bare || (spec.wordBound && (WORD.test(before) || WORD.test(after))) ||
        (spec.flatNest && marked) ? null : m);
      const span = (m) => { const k = markersFor(m); return wrap(k, inner(!!k)); };
      switch (n.name) {
        case "br": return "\n";
        // An image cannot ride in text: the preview offers Copy image (images.js).
        case "img": return "";
        // A task list's checkbox.
        case "input": return /^checkbox$/i.test(attr(n.tag, "type")) ? (/\schecked\b/i.test(n.tag) ? "[x]" : "[ ]") : "";
        case "strong": case "b": return span(spec.bold);
        case "em": case "i": return span(spec.italic);
        case "del": case "s": case "strike": return span(spec.strike);
        case "u": return span(spec.underline);
        case "code": return inlineCode(markersFor(spec.code), decodeEntities(textOf(n)));
        case "a": {
          const href = attr(n.tag, "href");
          // Compared before escaping, or an address holding a _ would not collapse.
          const label = decodeEntities(textOf(n)).trim();
          const same = spec.escape && bareAddress(label) === bareAddress(href);
          return linkText(same ? label : inner().trim(), href, !bare && spec.link === "markdown");
        }
        default: return LIST.test(n.name) ? "" : inner();
      }
    };
    return walk({ name: "span", children: nodes }).replace(/ *\n */g, "\n").trim().replace(/\n/g, spec.hardBreak);
  }

  // Code that itself holds a backtick needs a longer fence in Markdown.
  function inlineCode(marks, code) {
    if (!marks || !spec.escape || !code.includes("`")) return wrap(marks, code);
    const fence = "`".repeat(Math.max(...code.match(/`+/g).map((t) => t.length)) + 1);
    return `${fence} ${code} ${fence}`;
  }

  // Running text: a paragraph, or the text of a list item.
  const paragraph = (nodes) => (spec.escape ? escapeLineStarts(inline(nodes)) : inline(nodes));

  function renderList(list, indent) {
    const ordered = list.name === "ol";
    const start = parseInt(attr(list.tag, "start"), 10);
    let n = Number.isNaN(start) ? 1 : start;
    const items = [];
    for (const li of list.children) {
      if (li.name !== "li") continue;
      const marker = ordered ? `${n++}. ` : "- ";
      const hang = indent + " ".repeat(marker.length);
      const step = spec.nest === "marker" ? marker.length : spec.nest;
      let out = indent + marker;
      let last = "";   // the block written before, "" at the start of the item
      // In Markdown a table, quote or list runs on until a blank line, and a rule
      // right under text makes that text a heading. An indented code block is one
      // only after a blank line.
      const gap = (name) => (spec.escape && (/^(table|blockquote|ul|ol)$/.test(last) || name === "hr")) ||
        (name === "pre" && spec.codeBlock === "indent") ? "\n\n" : "\n";
      const put = (text, name) => {
        if (!text) return;
        out += (last ? gap(name) + hang : "") + text.replace(/\n(?!\n)/g, "\n" + hang);
        last = name;
      };
      let run = [];
      const flush = () => { put(paragraph(run), "p"); run = []; };
      for (const c of li.children) {
        if (LIST.test(c.name)) {
          flush();
          out += gap(c.name) + renderList(c, indent + " ".repeat(step));
          last = c.name;
        } else if (c.name === "p") run.push(...c.children, BR);   // a loose item's text
        else if (c.name && BLOCK_TAGS.test(c.name)) {
          flush();
          put(renderBlock(c), c.name);
        } else run.push(c);
      }
      flush();
      items.push(out);
    }
    return items.join("\n");
  }

  function renderTable(node) {
    const trs = [];
    const collect = (n) => {
      if (n.name === "tr") {
        const cells = n.children.filter((c) => c.name === "td" || c.name === "th");
        if (cells.length) trs.push(cells);
      } else (n.children || []).forEach(collect);
    };
    collect(node);
    if (!trs.length) return "";
    const text = (bare) => trs.map((r) => r.map((c) => inline(c.children, bare).replace(/ *\n/g, spec.cellBreak || " ")));
    const rows = text(false);
    if (spec.table === "dash") return rows.map((r) => r.join(" - ")).join("\n");
    if (spec.table === "gfm") {
      const line = (r) => "| " + r.map((c) => c.replace(/\|/g, "\\|")).join(" | ") + " |";
      const marks = { left: ":--", center: ":-:", right: "--:" };
      const rule = trs[0].map((c) => marks[attr(c.tag, "align").toLowerCase()] || "---");
      return [line(rows[0]), line(rule), ...rows.slice(1).map(line)].join("\n");
    }
    // Nothing formats inside a code fence, so the grid's cells carry no markers.
    const grid = formatTableRows(text(true));
    return grid.every((l) => lineWidth(l) <= spec.table)
      ? "```\n" + grid.join("\n") + "\n```"
      : stackTableRows(rows, spec.bold ? spec.bold[0] : "");
  }

  function renderCode(node) {
    const code = decodeEntities(textOf(node)).replace(/\n+$/, "");
    if (spec.codeBlock === "plain") return code;
    if (spec.codeBlock === "indent") return code.replace(/^/gm, "    ");
    const lang = spec.codeBlock === "fence-lang" ? (node.children.find((c) => c.name === "code")?.tag.match(/language-([\w+-]+)/)?.[1] ?? "") : "";
    return "```" + lang + "\n" + code + "\n```";
  }

  // A bold heading is one bold span: bold inside it adds no second pair of markers.
  const unbold = (nodes) => nodes.flatMap((n) => /^(strong|b)$/.test(n.name) ? unbold(n.children)
    : n.children ? [{ ...n, children: unbold(n.children) }] : [n]);
  function renderHeading(node) {
    if (spec.heading === "bold") return inline([{ name: "strong", children: unbold(node.children) }]);
    const text = inline(node.children);
    return spec.heading === "hash" ? "#".repeat(Math.min(Number(node.name[1]), spec.maxHeading)) + " " + text : text;
  }

  function renderBlock(node) {
    const name = node.name;
    if (LIST.test(name)) return renderList(node, "");
    if (name === "pre") return renderCode(node);
    if (name === "hr") return spec.hr;
    if (name === "table") return renderTable(node);
    if (/^h[1-6]$/.test(name)) return renderHeading(node);
    if (name === "p") return paragraph(node.children);
    if (name === "blockquote") {
      const body = renderBlocks(node.children);
      return spec.quote ? body.split("\n").map((l) => (l ? "> " + l : ">")).join("\n") : body;
    }
    return renderBlocks(node.children);
  }

  // Consecutive inline nodes form one paragraph; each block element is its own
  // block; blocks are separated by one blank line (none around a flush code block).
  function renderBlocks(nodes) {
    const blocks = [];
    let run = [];
    const flush = () => { if (run.length) blocks.push({ text: paragraph(run), code: false }); run = []; };
    for (const n of nodes) {
      if (n.name && BLOCK_TAGS.test(n.name)) { flush(); blocks.push({ text: renderBlock(n), code: n.name === "pre" }); }
      else run.push(n);
    }
    flush();
    const kept = blocks.filter((b) => b.text.trim());
    return kept.map((b, i) => (i === 0 ? "" : spec.codeFlush && (b.code || kept[i - 1].code) ? "\n" : "\n\n") + b.text).join("");
  }

  return (html) => renderBlocks(parseTree(html || "").children).replace(/\s+$/, "");
}

export const renderDialect = (html, spec) => makeRenderer(spec)(html);
