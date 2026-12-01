// Port of transform_outlook() from .claude/skills/message/scripts/serve.py lines 288-450.
// Adds Outlook-compatible inline styles. Word engine strips <style> blocks.

import { codeNewlinesToBr, stripHorizontalRules } from "./transform-shared";
import { tableColumnSpecs, applyNumericColumns } from "./numeric-columns";

const FONT = "font-family: Aptos, Calibri, Arial, sans-serif";
const SIZE = "font-size: 11pt";
const COLOR = "color: #000000";
const LINE = "mso-line-height-rule: exactly; line-height: 115%";
const BASE = `${FONT}; ${SIZE}; ${COLOR}; margin: 0; ${LINE}`;

function hasUserStyle(tag: string): boolean {
  return tag.includes('style="') || tag.includes("style='");
}

const SPACER = `<p style="${FONT}; ${SIZE}; ${COLOR}; margin: 0;">&nbsp;</p>`;

export function transformOutlook(html: string): string {
  let result = html;
  // Numeric table columns are detected before the transform drops `align`.
  const tableSpecs = tableColumnSpecs(html);

  result = stripHorizontalRules(result);

  // One blank-line spacer at every boundary between top-level blocks, on
  // marked's semantic output before any conversion, as the Gmail lane does.
  // A heading is never on the left, so the text under a heading stays flush.
  // Nested blocks match too (paragraphs in a quote or a loose list item).
  result = result.replace(
    /(<\/(?:p|table|blockquote|pre|ul|ol)>)\s*(<(?:p|h[1-6]|table|blockquote|pre|ul|ol)\b)/g,
    `$1\n${SPACER}\n$2`,
  );

  result = result.replace(
    /<h1[^>]*>([\s\S]*?)<\/h1>/g,
    `<p style="${FONT}; font-size: 14pt; font-weight: bold; ${COLOR}; margin: 0; mso-line-height-rule: exactly; line-height: 115%;">$1</p>`,
  );
  result = result.replace(
    /<h2[^>]*>([\s\S]*?)<\/h2>/g,
    `<p style="${FONT}; font-size: 12pt; font-weight: bold; ${COLOR}; margin: 0; mso-line-height-rule: exactly; line-height: 115%;">$1</p>`,
  );
  result = result.replace(
    /<h3[^>]*>([\s\S]*?)<\/h3>/g,
    `<p style="${FONT}; ${SIZE}; font-weight: bold; ${COLOR}; margin: 0; ${LINE};">$1</p>`,
  );
  result = result.replace(
    /<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/g,
    `<p style="${FONT}; ${SIZE}; font-weight: bold; ${COLOR}; margin: 0; ${LINE};">$1</p>`,
  );

  result = result.replace(/<p(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag) ? tag : `<p style="${BASE};">`,
  );

  // <s>: what Outlook on the web's own toolbar writes, and kept by the mail
  // app, Teams and the Word engine. Outlook on the web itself strips every
  // strikethrough form on paste (tested 20261201: s, strike, del, styled span).
  result = result.replace(/<del(?:\s[^>]*)?>/g, "<s>").replace(/<\/del>/g, "</s>");

  result = result.replace(
    /<code[^>]*>([\s\S]*?)<\/code>/g,
    (_m, inner) =>
      `<code style="font-family: 'Courier New', Consolas, monospace; font-size: 10pt; ${COLOR}; background-color: #f4f4f4; padding: 2pt 4pt;">${inner}</code>`,
  );

  result = result.replace(
    /<pre[^>]*>([\s\S]*?)<\/pre>/g,
    // The inner <code> was styled as an inline span by the rule above. Restyle
    // it with the font only: Outlook on the web drops the font on the <div>, and
    // inline padding would indent the first line alone. The trailing newline
    // sits before </code>, so drop it before the <br> pass.
    (_m, inner: string) =>
      `<div style="font-family: 'Courier New', Consolas, monospace; font-size: 10pt; ${COLOR}; background-color: #f4f4f4; padding: 6pt 8pt; margin: 0;">${codeNewlinesToBr(inner.replace(/^<code[^>]*>/, `<code style="font-family: 'Courier New', Consolas, monospace; font-size: 10pt; ${COLOR};">`).replace(/\n+(<\/code>)$/, "$1"))}</div>`,
  );

  result = result.replace(
    /<blockquote(?:\s[^>]*)?>/g,
    `<div style="margin: 0 0 0 4pt; border-left: 3px solid #999999; padding-left: 10pt; ${FONT}; ${SIZE}; ${COLOR};">`,
  );
  result = result.replace(/<\/blockquote>/g, "</div>");

  result = result.replace(/<ul(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag) ? tag : `<ul style="margin: 0; padding-left: 20pt; ${FONT}; ${SIZE}; ${COLOR};">`,
  );
  result = result.replace(/<ol(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag) ? tag : `<ol style="margin: 0; padding-left: 20pt; ${FONT}; ${SIZE}; ${COLOR};">`,
  );
  result = result.replace(/<li(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag) ? tag : `<li style="margin: 0; ${FONT}; ${SIZE}; ${COLOR}; ${LINE};">`,
  );

  result = result.replace(/<table(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag)
      ? tag
      : `<table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse; border: 1px solid #999999; ${FONT}; ${SIZE};">`,
  );
  result = result.replace(/<td(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag)
      ? tag
      : `<td style="border: 1px solid #999999; padding: 8pt; ${FONT}; ${SIZE}; ${COLOR}; ${LINE};">`,
  );
  result = result.replace(/<th(?:\s[^>]*)?>/g, (tag) =>
    hasUserStyle(tag)
      ? tag
      : `<th style="border: 1px solid #999999; padding: 8pt; font-weight: bold; background-color: #f2f2f2; ${FONT}; ${SIZE}; ${COLOR}; ${LINE};">`,
  );

  result = result.replace(/<a\s[^>]*>/g, (tag) => {
    if (hasUserStyle(tag)) return tag;
    const hrefMatch = tag.match(/href="[^"]*"/);
    const href = hrefMatch ? hrefMatch[0] : "";
    return `<a ${href} style="color: #0563c1; text-decoration: underline; ${FONT}; ${SIZE};">`;
  });

  result = applyNumericColumns(result, tableSpecs, "outlook");

  return result;
}
