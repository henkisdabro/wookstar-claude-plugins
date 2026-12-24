import { basename, extname, isAbsolute, join } from "node:path";
import { homedir } from "node:os";
import { attr } from "./client/text-common.js";

// Images in a draft. A local `![alt](path)` is read at build time and written
// into the page as a data: URI: the one form Gmail, Outlook on the web, Apple
// Mail and Outlook for Mac all keep on paste, each turning it into an inline
// attachment (tested 20261214; a localhost URL pastes as a broken image, and
// an image/png clipboard item beside the HTML is ignored). The preview shows
// the same bytes, so the built page stays one self-contained file.

// PNG, JPEG and GIF are the formats every mail client renders.
const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif" };

// An image is shown at most 600 px wide, the usual email column. It keeps up
// to twice that in pixels so it stays sharp on a retina screen; anything wider
// is scaled down, because the page carries each image once per body variant.
const DISPLAY_WIDTH = 600;
const MAX_PIXEL_WIDTH = DISPLAY_WIDTH * 2;

export interface EmbeddedImages {
  html: string;
  // One name per image, in order: the file name, or the URL of a hosted one.
  names: string[];
  warnings: string[];
}

// Bun.Image is built into Bun (no install, works offline) but only in recent
// releases; `Img` is null on a Bun without it.
type ImageLib = typeof Bun.Image | null;

export async function embedImages(
  html: string,
  fragmentDir: string,
  Img: ImageLib = (Bun as { Image?: typeof Bun.Image }).Image ?? null,
): Promise<EmbeddedImages> {
  const names: string[] = [];
  const warnings: string[] = [];
  const tags = [...html.matchAll(/<img\b[^>]*>/gi)];
  let out = "";
  let at = 0;
  for (const m of tags) {
    out += html.slice(at, m.index) + (await embedOne(m[0], fragmentDir, Img, names, warnings));
    at = m.index + m[0].length;
  }
  return { html: out + html.slice(at), names, warnings };
}

async function embedOne(tag: string, dir: string, Img: ImageLib, names: string[], warnings: string[]): Promise<string> {
  const src = attr(tag, "src");
  if (/^(https?:|data:)/i.test(src)) {
    names.push(src.startsWith("data:") ? "image" : src);
    return tag;
  }
  let path = src.replace(/^file:\/\//, "");
  // marked percent-encodes the path.
  try { path = decodeURI(path); } catch { /* a literal % in the name */ }
  const name = basename(path);
  const file = path.startsWith("~/") ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : join(dir, path);
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) throw new Error(`Unsupported image format: ${name} (use PNG, JPEG or GIF)`);
  if (!(await Bun.file(file).exists())) {
    throw new Error(`Image not found: ${path}` + (file === join(dir, path) ? ` (looked in ${dir})` : ""));
  }
  let bytes = await Bun.file(file).bytes();
  names.push(name);

  let width = "";
  if (!Img) {
    warnings.push(`${name} is embedded at full size: this Bun has no Bun.Image to scale it (update Bun)`);
  } else {
    let pixels: number;
    try {
      pixels = (await new Img(bytes).metadata()).width;
    } catch (err) {
      throw new Error(`Image unreadable: ${name} (${err instanceof Error ? err.message : err})`);
    }
    // A GIF may be animated, and scaling would keep one frame.
    if (pixels > MAX_PIXEL_WIDTH && mime !== "image/gif") {
      const scaled = new Img(bytes).resize(MAX_PIXEL_WIDTH);
      bytes = await (mime === "image/png" ? scaled.png() : scaled.jpeg({ quality: 85 })).bytes();
      pixels = MAX_PIXEL_WIDTH;
    }
    // The width attribute is what the composers keep on paste.
    if (!/\swidth\s*=/i.test(tag)) width = ` width="${Math.min(pixels, DISPLAY_WIDTH)}"`;
  }
  const uri = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  return tag.replace(/\ssrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, () => ` src="${uri}"`).replace(/\s*\/?>$/, `${width}>`);
}
