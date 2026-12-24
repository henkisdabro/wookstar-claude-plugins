// The Teams rich-text payload. Teams' composer keeps semantic HTML and puts
// its own margin around lists, tables, quotes and code blocks, but strips the
// inline styling the mail-app transform relies on: a border-left <div> loses its
// quote bar, and a code block built from <div><code>...<br> pastes as one
// inline-code chip per line. So this transform stays close to marked's output:
// real <blockquote> and <pre><code>, bold-paragraph headings, and blank-line
// spacers only where Teams adds no gap of its own - between paragraphs and
// before a heading.

import { stripHorizontalRules } from "./transform-shared";

const SPACER = "<p>&nbsp;</p>";

export function transformTeams(html: string): string {
  let result = stripHorizontalRules(html);

  // Paragraph boundaries, and a paragraph before a heading (the text under a
  // heading stays flush). Runs before headings become paragraphs.
  result = result.replace(/(<\/p>)\s*(<p>|<h[1-6][^>]*>)/g, `$1\n${SPACER}\n$2`);

  result = result.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g, "<p><strong>$1</strong></p>");

  // marked ends every code block with a newline, which Teams shows as a blank line.
  result = result.replace(/\n+(<\/code><\/pre>)/g, "$1");

  result = result.replace(/<del(?:\s[^>]*)?>/g, "<s>").replace(/<\/del>/g, "</s>");

  return result;
}
