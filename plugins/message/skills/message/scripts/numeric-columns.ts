// Numeric table columns in the two email payloads (Gmail and the mail app):
// right-aligned, monospaced and with tabular figures, so amounts line up the
// way they do in a spreadsheet.
//
// Detection runs on marked's HTML, before a transform drops the `align`
// attributes Markdown's :-- / :-: / --: produce. A column is numeric when it
// has at least one numeric body cell and every non-empty body cell is numeric
// (the header is ignored; empty cells and a lone "-" placeholder are skipped).
// The restyling runs on the transform's output and touches only numeric
// columns and columns with an alignment mark; every other byte is unchanged.

import { decodeEntities, isNumericCell, toLeadingMinus } from "./client/text-common.js";

export { isNumericCell, toLeadingMinus };

export interface ColumnSpec { numeric: boolean; align: "left" | "center" | "right" | null }
export interface TableSpec { columns: ColumnSpec[]; userStyled: boolean }

// Monospace stacks as complete inline declarations: Gmail keeps inline
// font-family; Outlook's Word engine reads the font only from the cell itself.
// Sizes are set a step below the body text so the mono glyphs match it optically
// (Gmail body is 13px Arial; the mail-app body is 11pt Aptos/Calibri).
export const GMAIL_MONO = "font-family: ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', 'Courier New', monospace";
export const OUTLOOK_MONO = "font-family: Consolas, 'SF Mono', Menlo, 'Liberation Mono', 'Courier New', monospace";
const MONO = {
  gmail: { family: GMAIL_MONO, size: "font-size: 12px" },
  outlook: { family: OUTLOOK_MONO, size: "font-size: 10pt" },
};

const PLACEHOLDER = /^-?$/;

const decode = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ""));

const TABLE_RE = /<table\b([^>]*)>([\s\S]*?)<\/table>/gi;
const ROW_RE = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const CELL_RE = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;

export function tableColumnSpecs(html: string): TableSpec[] {
  return [...html.matchAll(TABLE_RE)].map((t) => {
    let userStyled = /\sstyle\s*=/i.test(t[1]);
    const columns: ColumnSpec[] = [];
    const seen: { numeric: number; text: number }[] = [];
    for (const row of t[2].matchAll(ROW_RE)) {
      const rowCells = [...row[1].matchAll(CELL_RE)];
      const header = rowCells.every((c) => c[1].toLowerCase() === "th");
      rowCells.forEach((c, i) => {
        if (/\sstyle\s*=/i.test(c[2])) userStyled = true;
        columns[i] ??= { numeric: false, align: null };
        seen[i] ??= { numeric: 0, text: 0 };
        const align = c[2].match(/\salign\s*=\s*"(left|center|right)"/i)?.[1]?.toLowerCase();
        if (align) columns[i].align = align as ColumnSpec["align"];
        if (header) return;
        const v = decode(c[3]).trim();
        if (PLACEHOLDER.test(v)) return;
        if (isNumericCell(v)) seen[i].numeric++; else seen[i].text++;
      });
    }
    columns.forEach((c, i) => { c.numeric = seen[i].numeric > 0 && seen[i].text === 0; });
    return { columns, userStyled };
  });
}

function restyle(tag: string, add: string[], drop: RegExp | null): string {
  const m = tag.match(/\sstyle="([^"]*)"/);
  const decls = (m ? m[1] : "").split(";").map((d) => d.trim()).filter((d) => d && !(drop && drop.test(d)));
  const style = [...decls, ...add].join("; ") + ";";
  return m ? tag.replace(m[0], ` style="${style}"`) : tag.replace(/^<(td|th)/i, `<$1 style="${style}"`);
}

// Restyle the numeric and aligned columns of every table in a transformed payload, using
// the specs detected on the HTML before the transform. Tables are matched by
// order; a table the author styled by hand is left exactly as written.
export function applyNumericColumns(html: string, specs: TableSpec[], flavour: keyof typeof MONO): string {
  const mono = MONO[flavour];
  let n = 0;
  return html.replace(TABLE_RE, (table) => {
    const spec = specs[n++];
    if (!spec || spec.userStyled || !spec.columns.some((c) => c.numeric || c.align)) return table;
    return table.replace(ROW_RE, (row) => {
      let i = 0;
      return row.replace(CELL_RE, (cell, kind, attrs, content) => {
        const col = spec.columns[i++];
        const tag = `<${kind}${attrs}>`;
        // On a text column, only the author's own alignment mark is put back.
        if (!col?.numeric) return col?.align ? restyle(tag, [`text-align: ${col.align}`], null) + content + `</${kind}>` : cell;
        const align = `text-align: ${col.align ?? "right"}`;
        if (kind.toLowerCase() === "th") return restyle(tag, [align], null) + content + `</${kind}>`;
        // A plain-text cell with a bracketed negative is rewritten with a minus;
        // a cell holding markup is left as written.
        const body = /</.test(content) ? content : toLeadingMinus(content);
        return restyle(tag, [align, mono.family, mono.size, "font-variant-numeric: tabular-nums"], /^font-(family|size)\s*:/i)
          + body + `</${kind}>`;
      });
    });
  });
}
