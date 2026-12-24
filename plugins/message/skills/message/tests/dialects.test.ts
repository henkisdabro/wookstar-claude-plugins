import { test, expect, describe } from "bun:test";
import { fragmentHtml } from "./helpers";
import { renderDialect, DIALECTS } from "../scripts/client/dialects.js";

// One rich fixture through the real parser, asserted against every dialect.
const FIXTURE = [
  "# Weekly update",
  "",
  "Hello **team**, a *quick* note with ~~old~~ news and `npm test`.",
  "Second line of the paragraph.",
  "",
  "> Quoted line",
  "> second line",
  "",
  "- Item one",
  "  - Nested item",
  "- Item [docs](https://example.com/docs)",
  "",
  "1. First",
  "2. Second",
  "",
  "```js",
  "const x = 1;",
  "```",
  "",
  "| Name | Qty |",
  "|---|---|",
  "| Apples | 3 |",
].join("\n");

const html = (body: string) => fragmentHtml(body, "channel: markdown");
const render = async (id: string, body = FIXTURE) => renderDialect(await html(body), DIALECTS[id]);

const EXPECTED: Record<string, string> = {
  plain: [
    "Weekly update",
    "",
    "Hello team, a quick note with old news and npm test.",
    "Second line of the paragraph.",
    "",
    "Quoted line",
    "second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item docs (https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "const x = 1;",
    "",
    "Name - Qty",
    "Apples - 3",
  ].join("\n"),
  whatsapp: [
    "*Weekly update*",
    "",
    "Hello *team*, a _quick_ note with ~old~ news and `npm test`.",
    "Second line of the paragraph.",
    "",
    "> Quoted line",
    "> second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item docs (https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "```",
    "const x = 1;",
    "```",
    "```",
    "Name    Qty",
    "------  ---",
    "Apples    3",
    "```",
  ].join("\n"),
  slack: [
    "**Weekly update**",
    "",
    "Hello **team**, a *quick* note with ~~old~~ news and `npm test`.",
    "Second line of the paragraph.",
    "",
    "> Quoted line",
    "> second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item docs (https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "```",
    "const x = 1;",
    "```",
    "",
    "```",
    "Name    Qty",
    "------  ---",
    "Apples    3",
    "```",
  ].join("\n"),
  telegram: [
    "**Weekly update**",
    "",
    "Hello **team**, a __quick__ note with ~~old~~ news and `npm test`.",
    "Second line of the paragraph.",
    "",
    "Quoted line",
    "second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item docs (https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "```",
    "const x = 1;",
    "```",
    "",
    "```",
    "Name    Qty",
    "------  ---",
    "Apples    3",
    "```",
  ].join("\n"),
  discord: [
    "# Weekly update",
    "",
    "Hello **team**, a *quick* note with ~~old~~ news and `npm test`.",
    "Second line of the paragraph.",
    "",
    "> Quoted line",
    "> second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item [docs](https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    "```",
    "Name    Qty",
    "------  ---",
    "Apples    3",
    "```",
  ].join("\n"),
  reddit: [
    "# Weekly update",
    "",
    "Hello **team**, a *quick* note with ~~old~~ news and `npm test`.  ",
    "Second line of the paragraph.",
    "",
    "> Quoted line  ",
    "> second line",
    "",
    "- Item one",
    "    - Nested item",
    "- Item [docs](https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "    const x = 1;",
    "",
    "| Name | Qty |",
    "| --- | --- |",
    "| Apples | 3 |",
  ].join("\n"),
  markdown: [
    "# Weekly update",
    "",
    "Hello **team**, a *quick* note with ~~old~~ news and `npm test`.  ",
    "Second line of the paragraph.",
    "",
    "> Quoted line  ",
    "> second line",
    "",
    "- Item one",
    "  - Nested item",
    "- Item [docs](https://example.com/docs)",
    "",
    "1. First",
    "2. Second",
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    "| Name | Qty |",
    "| --- | --- |",
    "| Apples | 3 |",
  ].join("\n"),
};

describe("every dialect renders the shared rich fixture", () => {
  for (const [id, expected] of Object.entries(EXPECTED)) {
    test(id, async () => {
      expect(await render(id)).toBe(expected);
    });
  }

  test("every dialect spec has a fixture expectation", () => {
    expect(Object.keys(DIALECTS).sort()).toEqual(Object.keys(EXPECTED).sort());
  });
});

describe("dialect details", () => {
  test("Discord caps headings at three hashes", async () => {
    expect(await render("discord", "#### Deep heading")).toBe("### Deep heading");
  });

  test("bare-url links collapse in markup dialects", async () => {
    expect(await render("discord", "https://example.com")).toBe("https://example.com");
    expect(await render("markdown", "[https://example.com](https://example.com)")).toBe("https://example.com");
  });

  test("Markdown nests under an ordered item by the marker width", async () => {
    expect(await render("markdown", "1. a\n   - b\n2. c")).toBe("1. a\n   - b\n2. c");
  });

  test("Reddit and Markdown keep the language-free fence content verbatim", async () => {
    expect(await render("markdown", "```\na *b* c\n```")).toBe("```\na *b* c\n```");
  });

  test("raw <u> becomes Discord underline, plain text elsewhere", async () => {
    expect(await render("discord", "x <u>under</u> y")).toBe("x __under__ y");
    expect(await render("slack", "x <u>under</u> y")).toBe("x under y");
  });

  test("dialects introduce no em or en dash", async () => {
    for (const id of Object.keys(DIALECTS)) expect(await render(id)).not.toMatch(new RegExp("[" + String.fromCharCode(0x2013, 0x2014) + "]"));
  });

  test("Slack keeps a grid up to its wider desktop budget, WhatsApp stacks", async () => {
    const wide = "| Channel | Budget | Spend | Status |\n|---|---|---|---|\n| Search | $6,000 | $5,412 | Live |";
    expect((await render("slack", wide)).startsWith("```")).toBe(true);
    expect(await render("whatsapp", wide)).toBe("*Search*\nBudget: $6,000\nSpend: $5,412\nStatus: Live");
  });
});

describe("blocks inside a list item", () => {
  const STEPS = "1. Run this:\n\n   ```bash\n   if true; then\n     echo hi\n   fi\n   ```\n\n   Then wait.\n2. Done\n\n   > quoted";

  test("a code block keeps its fence, language and indentation, and a quote its >", async () => {
    expect(await render("markdown", STEPS)).toBe(
      "1. Run this:\n   ```bash\n   if true; then\n     echo hi\n   fi\n   ```\n   Then wait.\n2. Done\n   > quoted");
    expect(await render("slack", STEPS)).toBe(
      "1. Run this:\n   ```\n   if true; then\n     echo hi\n   fi\n   ```\n   Then wait.\n2. Done\n   > quoted");
  });

  // Read back by the parser, the payload must give the blocks the draft has.
  const BLOCKS = { table: "| A | B |\n|---|---|\n| 1 | 2 |", quote: "> said", list: "- in\n- in2", numbers: "3. in" };
  for (const id of ["markdown", "reddit"]) {
    test(`${id} keeps a block and what follows it apart`, async () => {
      const blocks = (h: string) => h.replace(/<\/?p>|\n/g, "");
      for (const [name, block] of Object.entries(BLOCKS)) for (const next of ["tail", BLOCKS.table, BLOCKS.quote, "***"]) {
        const body = "- lead\n\n" + `${block}\n\n${next}`.replace(/^(?=.)/gm, "  ") + "\n- last";
        expect([name, next, blocks(await html(await render(id, body)))]).toEqual([name, next, blocks(await html(body))]);
      }
    });
  }

  test("the chat dialects keep their items compact", async () => {
    const body = "- lead\n\n  > said\n\n  tail\n  - in\n\n  after";
    expect(await render("whatsapp", body)).toBe("- lead\n  > said\n  tail\n  - in\n  after");
    expect(await render("slack", body)).toBe("- lead\n  > said\n  tail\n  - in\n  after");
    expect(await render("plain", body)).toBe("- lead\n  said\n  tail\n  - in\n  after");
  });

  test("Reddit's indented code gets the blank line it needs", async () => {
    expect(await render("reddit", "- Run:\n\n  ```\n  ls\n  ```")).toBe("- Run:\n\n      ls");
  });
});

describe("headings written as one bold line", () => {
  test("bold inside the heading adds no second pair of markers", async () => {
    expect(await render("whatsapp", "## **Launch plan**")).toBe("*Launch plan*");
    expect(await render("slack", "## **Launch plan**")).toBe("**Launch plan**");
  });

  test("Telegram keeps only the outer format", async () => {
    expect(await render("telegram", "## Launch *plan* now")).toBe("**Launch plan now**");
    expect(await render("slack", "## Launch *plan* now")).toBe("**Launch *plan* now**");
  });
});

describe("GFM tables", () => {
  test("alignment marks are kept", async () => {
    expect(await render("markdown", "| A | B | C | D |\n|:--|:-:|--:|---|\n| 1 | 2 | 3 | 4 |"))
      .toBe("| A | B | C | D |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |");
  });

  test("a line break in a cell stays inside its row", async () => {
    const table = "| A | B |\n|---|---|\n| Ads | one<br>two |";
    expect(await render("markdown", table)).toBe("| A | B |\n| --- | --- |\n| Ads | one<br>two |");
    expect(await render("reddit", table)).toBe("| A | B |\n| --- | --- |\n| Ads | one two |");
  });
});

describe("literal characters in the Markdown destinations", () => {
  // Read back by the parser, the payload must give the text the draft shows.
  const LITERAL = ["\\_\\_init\\_\\_.py and \\*args\\*", "\\# of seats: 40", "\\- 5 degrees", "1\\. not a list", "Press &lt;kbd&gt; now",
    "``a`b`` and \\`c\\`", "\\~\\~kept\\~\\~ ~5 and ~6", "\\[a\\](b)", "C:\\Users\\\\\\_x", "- \\# in a list", "&amp;lt; as typed"];
  for (const id of ["markdown", "reddit"]) {
    test(`${id} escapes what would format, so it reads back as written`, async () => {
      for (const body of LITERAL) expect([body, await html(await render(id, body))]).toEqual([body, await html(body)]);
    });
  }

  test("text that formats nothing is left clean", async () => {
    for (const clean of ["snake_case and 2 * 3 = 6", "a < b & c", "C:\\Users", "~5 minutes", "#launch #writing", "https://example.com/_a_b"]) {
      expect(await render("markdown", clean)).toBe(clean);
    }
  });

  test("the other dialects are not escaped", async () => {
    expect(await render("whatsapp", "\\# of seats")).toBe("# of seats");
  });
});

describe("word-boundary dialects", () => {
  const MID = "un**bold**ed, it*al*ic, ~~strike~~through and a **bold** word, (**edge**)";

  test("WhatsApp writes a span inside a word plain, and keeps markers at word edges", async () => {
    expect(await render("whatsapp", MID)).toBe("unbolded, italic, strikethrough and a *bold* word, (*edge*)");
  });

  test("Slack takes pasted Markdown, which formats inside a word too", async () => {
    expect(await render("slack", MID)).toBe("un**bold**ed, it*al*ic, ~~strike~~through and a **bold** word, (**edge**)");
  });

  test("nested spans at a word edge keep both markers", async () => {
    expect(await render("whatsapp", "***bold italic*** next")).toBe("_*bold italic*_ next");
  });

  test("Telegram: plain inside a word, the outermost format only, links as text (url)", async () => {
    expect(await render("telegram", MID)).toBe("unbolded, italic, strikethrough and a **bold** word, (**edge**)");
    expect(await render("telegram", "***bold italic*** and **~~bold strike~~**")).toBe("__bold italic__ and **bold strike**");
    expect(await render("telegram", "[Example](https://example.com)")).toBe("Example (https://example.com)");
  });

  test("a link labelled with its own address prints it once", async () => {
    expect(await render("whatsapp", "[example.com](https://example.com/)")).toBe("https://example.com/");
  });

  test("Discord formats inside a word, so it keeps the markers", async () => {
    expect(await render("discord", "un**bold**ed")).toBe("un**bold**ed");
  });
});

describe("shared link and table helpers", () => {
  test("linkText collapses a label that is its own address, scheme, mailto: or trailing slash aside", async () => {
    const { linkText } = await import("../scripts/client/text-common.js");
    expect(linkText("example.com", "https://example.com/")).toBe("https://example.com/");
    expect(linkText("a@example.com", "mailto:a@example.com")).toBe("a@example.com");
    expect(linkText("Example", "https://example.com")).toBe("Example (https://example.com)");
    expect(linkText("Example", "https://example.com", true)).toBe("[Example](https://example.com)");
  });

  test("stackedBlocks gives a title per row, and an untitled block for a header-only table", async () => {
    const { stackedBlocks } = await import("../scripts/client/text-common.js");
    expect(stackedBlocks([["Item", "Amount"], ["Media", "$1,300"]])).toEqual([{ title: "Media", lines: ["Amount: $1,300"] }]);
    expect(stackedBlocks([["Item", "Amount"]])).toEqual([{ title: "", lines: ["Item", "Amount"] }]);
  });
});
