import { test, expect, describe } from "bun:test";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../scripts/build";
import { embedImages } from "../scripts/images";
import { imageReminder, imageButtonLabel, stripImages } from "../scripts/client/images.js";
import { destinationById } from "../scripts/client/destinations.js";
import { renderDialect, DIALECTS } from "../scripts/client/dialects.js";

// A 1x1 PNG, written out so the expected data: URI is a literal.
const PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FRONT = "---\nto: a@example.com\nsubject: Test\n---\n\n";

async function inDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "msg-img-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const widthOf = async (dataUri: string) =>
  (await new Bun.Image(Buffer.from(dataUri.split(",")[1], "base64")).metadata()).width;

describe("images in a draft", () => {
  test("a local image is embedded as a data: URI in every body", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "shot.png"), Buffer.from(PX, "base64"));
      await writeFile(join(dir, "d.fragment.md"), FRONT + "Before\n\n![screenshot](shot.png)\n\nAfter\n");
      const r = await build(join(dir, "d.fragment.md"));
      const img = `<img src="data:image/png;base64,${PX}" alt="screenshot" width="1">`;
      for (const body of [r.gmailBody, r.outlookBody, r.teamsBody, r.rawBody]) expect(body).toContain(img);
      expect(r.html).toContain('data-images="[&quot;shot.png&quot;]"');
    });
  });

  test("a missing image file is a build error that names it", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "d.fragment.md"), FRONT + "![screenshot](shot.png)\n");
      await expect(build(join(dir, "d.fragment.md"))).rejects.toThrow(`Image not found: shot.png (looked in ${dir})`);
    });
  });

  test("a format mail clients do not render is a build error", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
      await writeFile(join(dir, "d.fragment.md"), FRONT + "![logo](logo.svg)\n");
      await expect(build(join(dir, "d.fragment.md"))).rejects.toThrow("Unsupported image format: logo.svg (use PNG, JPEG or GIF)");
    });
  });

  test("a file name with an apostrophe, and a path with spaces in angle brackets, embed", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "Sam's shot.png"), Buffer.from(PX, "base64"));
      await writeFile(join(dir, "d.fragment.md"), FRONT + "![a](<Sam's shot.png>)\n");
      expect((await build(join(dir, "d.fragment.md"))).rawBody).toContain(`src="data:image/png;base64,${PX}"`);
    });
  });

  test("a bare space in the path is a build error that says how to write it", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "d.fragment.md"), FRONT + "![shot](Screenshot 2026-12-24 at 10.15.30.png)\n");
      await expect(build(join(dir, "d.fragment.md"))).rejects.toThrow(
        "Image path with a space: Screenshot 2026-12-24 at 10.15.30.png - put it in angle brackets: ![alt](<Screenshot 2026-12-24 at 10.15.30.png>)");
      await writeFile(join(dir, "d.fragment.md"), FRONT + "Write `![shot](my shot.png)` like this\n");
      expect((await build(join(dir, "d.fragment.md"))).rawBody).toContain("my shot.png");
    });
  });

  test("a raw <img> is embedded whatever its case and quotes", async () => {
    await inDir(async (dir) => {
      await writeFile(join(dir, "a.png"), Buffer.from(PX, "base64"));
      expect((await embedImages("<IMG SRC='a.png'>", dir)).html).toBe(`<IMG src="data:image/png;base64,${PX}" width="1">`);
    });
  });

  test("a hosted image is left as a link", async () => {
    const r = await embedImages('<p><img src="https://example.com/a.png" alt="a"></p>', "/nowhere");
    expect(r.html).toBe('<p><img src="https://example.com/a.png" alt="a"></p>');
    expect(r.names).toEqual(["https://example.com/a.png"]);
  });

  test("a screenshot wider than 1200 px is scaled to 1200 and shown at 600", async () => {
    await inDir(async (dir) => {
      const wide = await new Bun.Image(Buffer.from(PX, "base64")).resize(2400, 4).png().bytes();
      await writeFile(join(dir, "wide.png"), wide);
      const r = await embedImages('<img src="wide.png" alt="w">', dir);
      const m = r.html.match(/^<img src="(data:image\/png;base64,[^"]+)" alt="w" width="600">$/);
      expect(m).not.toBeNull();
      expect(await widthOf(m![1])).toBe(1200);
      expect(r.warnings).toEqual([]);
    });
  });

  test("an image between 600 and 1200 px keeps its bytes and shows at 600", async () => {
    await inDir(async (dir) => {
      const mid = await new Bun.Image(Buffer.from(PX, "base64")).resize(800, 4).png().bytes();
      await writeFile(join(dir, "mid.png"), mid);
      const r = await embedImages('<img src="mid.png" alt="m">', dir);
      expect(r.html).toBe(`<img src="data:image/png;base64,${Buffer.from(mid).toString("base64")}" alt="m" width="600">`);
    });
  });

  test("without an image library the original is embedded with a warning", async () => {
    await inDir(async (dir) => {
      const wide = await new Bun.Image(Buffer.from(PX, "base64")).resize(2400, 4).png().bytes();
      await writeFile(join(dir, "wide.png"), wide);
      const r = await embedImages('<img src="wide.png" alt="w">', dir, null);
      expect(r.html).toBe(`<img src="data:image/png;base64,${Buffer.from(wide).toString("base64")}" alt="w">`);
      expect(r.warnings).toEqual(["wide.png is embedded at full size: this Bun has no Bun.Image to scale it (update Bun)"]);
    });
  });
});

describe("destinations that cannot carry an image", () => {
  test("a text-only destination gets a paste-it-separately reminder", () => {
    expect(imageReminder(destinationById("whatsapp"), ["shot.png"]))
      .toBe("1 image is not included for WhatsApp - paste the text, then Copy image and paste again.");
    expect(imageReminder(destinationById("slack"), ["a.png", "b.jpg"]))
      .toBe("2 images are not included for Slack - paste the text, then copy and paste each image.");
  });

  test("each image gets its own Copy image button", () => {
    expect(imageButtonLabel(0, 1)).toBe("Copy image");
    expect(imageButtonLabel(1, 3)).toBe("Copy image 2");
  });

  test("Gmail, the mail app, Teams and iMessage carry the image, so there is no reminder", () => {
    for (const id of ["gmail", "mail", "teams", "imessage"]) expect(imageReminder(destinationById(id), ["shot.png"])).toBe("");
    expect(imageReminder(destinationById("whatsapp"), [])).toBe("");
  });

  test("the image is left out of the text", () => {
    const html = '<p>Before</p>\n<p><img src="data:image/png;base64,AAAA" alt="screenshot" width="1"></p>\n<p>After</p>\n';
    expect(renderDialect(html, DIALECTS.plain)).toBe("Before\n\nAfter");
    expect(stripImages(html)).toBe("<p>Before</p>\n\n<p>After</p>\n");
  });
});
