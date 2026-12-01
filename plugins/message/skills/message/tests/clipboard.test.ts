import { test, expect } from "bun:test";
import { mailAppHtml } from "../scripts/client/clipboard.js";

// Outlook on the web keeps strikethrough only from a paste it takes for Word
// desktop (roosterjs looks for the Word namespace or ProgId=Word.Document), and
// that path loosens list spacing, so only a draft with a strikethrough goes as Word.
test("a mail-app copy with a strikethrough is a Word desktop document around the body", () => {
  const doc = mailAppHtml("<p>a <s>b</s></p>");
  expect(doc).toContain('xmlns:w="urn:schemas-microsoft-com:office:word"');
  expect(doc).toContain("<meta name=ProgId content=Word.Document>");
  expect(doc).toContain("<!--StartFragment--><p>a <s>b</s></p><!--EndFragment-->");
});

test("a mail-app copy without one is the body as it is", () => {
  expect(mailAppHtml("<p>a <b>b</b></p>")).toBe("<p>a <b>b</b></p>");
});
