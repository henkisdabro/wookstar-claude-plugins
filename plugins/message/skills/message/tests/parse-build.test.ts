import { test, expect, describe } from "bun:test";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseFragment, validateFragment } from "../scripts/parse";
import { build } from "../scripts/build";

async function withFragment(name: string, content: string, fn: (path: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "msg-test-"));
  const path = join(dir, name);
  await writeFile(path, content, "utf-8");
  try {
    await fn(path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("validateFragment", () => {
  test("passes a clean fragment", () => {
    expect(validateFragment({ to: "a@b.com", subject: "Hi" } as never, "Body")).toEqual([]);
  });

  test("flags an em dash in the body", () => {
    const errs = validateFragment({ to: "a@b.com", subject: "Hi" } as never, "text — more");
    expect(errs.some((e) => /dash/i.test(e))).toBe(true);
  });

  test("flags an en dash in the subject", () => {
    const errs = validateFragment({ to: "a@b.com", subject: "Q1 – Q2" } as never, "Body");
    expect(errs.some((e) => /dash/i.test(e))).toBe(true);
  });

  test("flags the Windows-1252 mojibake em dash", () => {
    const errs = validateFragment({ to: "a@b.com", subject: "Hi" } as never, "cost â more");
    expect(errs.some((e) => /dash/i.test(e))).toBe(true);
  });
});

const parse = async (frontmatter: string) => {
  let meta = {} as Awaited<ReturnType<typeof parseFragment>>["meta"];
  await withFragment("fm.fragment.md", `---\n${frontmatter}\n---\n\nBody\n`, async (p) => { meta = (await parseFragment(p)).meta; });
  return meta;
};

describe("frontmatter", () => {
  test("a value quoted as a whole loses its quotes; quotes inside it stay", async () => {
    expect(await parse('to: "Jane <jane@example.com>"\nsubject: "Re: Q3 plan"\nchannel: "gmail"'))
      .toEqual({ to: "Jane <jane@example.com>", subject: "Re: Q3 plan", channel: "gmail" });
    expect((await parse("subject: 'It''s on'")).subject).toBe("It's on");
    expect((await parse('to: "Doe, Jane" <jane@example.com>')).to).toBe('"Doe, Jane" <jane@example.com>');
    expect((await parse("subject: Re: Q3 plan")).subject).toBe("Re: Q3 plan");
  });

  test("keys are read in any case", async () => {
    expect(await parse("To: a@x.com\nCc: b@x.com\nBCC: c@x.com")).toEqual({ to: "a@x.com", cc: "b@x.com", bcc: "c@x.com" });
  });

  test("a list or a text block under a known key is an error, never a dropped recipient", async () => {
    const fix = "Write `cc` on one line, separated by commas: cc: a@example.com, b@example.com";
    await expect(parse("to: a@x.com\ncc:\n  - b@x.com\n  - c@x.com")).rejects.toThrow(fix);
    await expect(parse("to: a@x.com\ncc:\n- b@x.com")).rejects.toThrow(fix);
    await expect(parse("to: a@x.com\ncc: [b@x.com, c@x.com]")).rejects.toThrow(fix);
    await expect(parse("to: a@x.com\nsubject: >-\n  Folded")).rejects.toThrow("Write `subject` on one line");
  });

  test("a text block under the author's own key is skipped", async () => {
    expect(await parse("to: a@x.com\nsubject: Real\nnote: |\n  to: was old@x.com\n  subject: old one"))
      .toMatchObject({ to: "a@x.com", subject: "Real" });
  });
});

// The build error for a body, or "" when it builds.
const errorFor = async (body: string) => {
  let error = "";
  await withFragment("body.fragment.md", `---\nchannel: plain\n---\n\n${body}\n`, async (p) => { await build(p).catch((e) => { error = e.message; }); });
  return error;
};

describe("text that would vanish from the page", () => {
  test("a word in angle brackets is an error that names it", async () => {
    expect(await errorFor("Hi <name>, use List<String> too")).toBe(
      "<name> in the body reads as HTML and would vanish - put it in backticks, or write \\<name>; " +
      "<String> in the body reads as HTML and would vanish - put it in backticks, or write \\<String>");
  });

  test("so is an element that would swallow the rest of the page", async () => {
    expect(await errorFor("Put the <script> tag before the end")).toContain("<script> in the body");
    expect(await errorFor("Your <title> is too long")).toContain("<title> in the body");
    expect(await errorFor("Keep\n\n<!-- this")).toContain("<!-- in the body");
  });

  test("real HTML, comments, links and escaped or quoted-as-code text build", async () => {
    for (const ok of ['x <u>under</u> <font color="red">y</font><br>z', "a <!-- note --> b", "<https://example.com> <jane@example.com>",
      "\\<name>, `<name>` and 3 < 4", "```\n<script>\n```", '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', "Word <o:p></o:p>"]) {
      expect([ok, await errorFor(ok)]).toEqual([ok, ""]);
    }
  });
});

describe("parseFragment", () => {
  test("parses CRLF frontmatter", async () => {
    const crlf = "---\r\nto: a@b.com\r\nsubject: Hi\r\n---\r\nBody line\r\n";
    await withFragment("crlf.fragment.md", crlf, async (p) => {
      const { meta } = await parseFragment(p);
      expect(meta.to).toBe("a@b.com");
      expect(meta.subject).toBe("Hi");
    });
  });

  test("single newline in a paragraph is a line break (sign-off stays two lines)", async () => {
    const frag = "---\nto: a@b.com\nsubject: Hi\n---\n\nHello.\n\nBest,\nAlex\n";
    await withFragment("signoff.fragment.md", frag, async (p) => {
      const { bodyHtml } = await parseFragment(p);
      expect(bodyHtml).toContain("Best,<br>Alex");
    });
  });
});

describe("build injection", () => {
  test("preserves $-sequences in body/subject", async () => {
    const frag = "---\nto: a@b.com\nsubject: Budget in $'000s and $& signs\n---\n\nTracked in $'000s here.\n";
    await withFragment("dollar.fragment.md", frag, async (p) => {
      const { html } = await build(p);
      expect(html).toContain("Tracked in $&#39;000s here.");
      expect(html).toContain("Budget in $&#39;000s and $&amp; signs");
    });
  });

  test("only the page's own scripts carry the policy's nonce, and both parse", async () => {
    const frag = '---\nto: a@b.com\nsubject: Hi\n---\n\n<svg onload="x()"></svg> <script>x()</script>\n';
    await withFragment("nonce.fragment.md", frag, async (p) => {
      const { html } = await build(p);
      const nonce = html.match(/http-equiv="Content-Security-Policy" content="script-src 'nonce-([\w-]+)';/)![1];
      expect((await build(p)).html).not.toContain(nonce);
      const own = [...html.matchAll(new RegExp(`<script nonce="${nonce}">([\\s\\S]*?)</script>`, "g"))].map((m) => m[1]);
      expect(own.length).toBe(2);
      for (const js of own) expect(() => new Function(js)).not.toThrow();
      // An inline handler in the page itself would be blocked with the draft's.
      expect(html.slice(html.indexOf("<main"), html.indexOf('id="outlook-body"'))).not.toMatch(/\son\w+=/);
    });
  });

  test("inlines the client helpers and consumes the marker", async () => {
    const frag = "---\nto: a@b.com\nsubject: Hi\n---\n\nHello.\n";
    await withFragment("inj.fragment.md", frag, async (p) => {
      const { html } = await build(p);
      expect(html).toContain("function buildMailto");
      expect(html).toContain("const renderDialect");
      expect(html).not.toContain("INJECT:CLIENT_JS");
      expect(html).not.toContain("export function");
    });
  });
});
