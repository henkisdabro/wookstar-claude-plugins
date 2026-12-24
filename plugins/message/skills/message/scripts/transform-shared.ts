// True for a tag the author styled by hand, which the email transforms leave alone.
export function hasUserStyle(tag: string): boolean {
  return tag.includes('style="') || tag.includes("style='");
}

// The href of an <a> tag, ready to write into a new tag, however it was quoted.
export function hrefAttr(tag: string): string {
  const href = tag.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return href ? `href="${(href[1] ?? href[2] ?? href[3]).replace(/"/g, "&quot;")}"` : "";
}

// Shared policy for both email transforms: a code block keeps its lines and
// its indentation. In a <div> a literal \n renders as a space and spaces
// collapse, so newlines become <br> and leading or repeated spaces (a tab
// counts as four) become &nbsp;. Trailing newlines (marked always emits one
// before </code>) are stripped so blocks don't end with a blank line.
export function codeWhitespace(inner: string): string {
  const nbsp = (run: string) => "&nbsp;".repeat(run.length);
  return inner.replace(/\n+$/, "").split(/(<[^>]*>)/).map((part) => part.startsWith("<") ? part
    : part.replace(/\t/g, "    ").replace(/^ +| {2,}/gm, nbsp).replace(/\n/g, "<br>")).join("");
}

// Every rich-text transform strips <hr> BEFORE inserting blank-line spacers, so a
// paragraph boundary that had a rule between the paragraphs still reads as a
// plain paragraph boundary and keeps its spacer.
export function stripHorizontalRules(html: string): string {
  return html.replace(/<hr\s*\/?>/g, "");
}
