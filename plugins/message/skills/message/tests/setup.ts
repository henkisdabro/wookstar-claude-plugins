import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Loaded before the suite (scripts/package.json): one temp folder for the whole
// run, so the port files and server logs that outlive a test go with it.
const dir = mkdtempSync(join(tmpdir(), "msg-suite-"));
process.env.TMPDIR = dir;
afterAll(() => rmSync(dir, { recursive: true, force: true }));
