import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

assert.ok(process.env.TMPDIR);
installAppHooks(new URL("..", import.meta.url).pathname);
const moduleUrl = new URL("../lib/v1-placeholder-sync.ts", import.meta.url);
const baseline = process.argv[2] ? await fs.readFile(process.argv[2], "utf8") : null;
if (baseline !== null) registerHooks({ load(url, context, next) {
  if (url === moduleUrl.href) return { format: "module-typescript", source: baseline, shortCircuit: true };
  return next(url, context);
} });
const { loadV1Records } = await import(moduleUrl.href);
const { check, done } = checker();
const root = await fs.mkdtemp(path.join(process.env.TMPDIR, "vw163-"));
const real = { lstat: fs.lstat, readFile: fs.readFile, readdir: fs.readdir };
const page = (n) => path.join(root, "work", `page_00${n}.md`);
const linkedFolder = path.join(root, "linked_work");
const files = ["Page 1\n\nOriginal one.\n", "Page 2\n\nOriginal two.\n"];
try {
  await fs.mkdir(path.join(root, "work"));
  await Promise.all(files.map((text, i) => fs.writeFile(page(i + 1), text)));
  await fs.writeFile(path.join(root, "README"), "Fixture only\n");
  const baselineRows = await loadV1Records(root);
  await check("Normal page records preserve their text, ID, and hash", () => {
    assert.deepEqual(baselineRows.records.map(({ page_id, md, sha256 }) => [page_id, md, sha256]), files.map((text, i) => [
      `work/p00${i + 1}`, text, createHash("sha256").update(text).digest("hex"),
    ]));
    assert.equal(baselineRows.bytes, files.reduce((n, text) => n + Buffer.byteLength(text), 0));
  });
  let blocked = 0;
  fs.readdir = async (dir, options) => {
    assert.notEqual(dir, linkedFolder, "A linked folder must not be inspected");
    const entries = await real.readdir(dir, options);
    if (dir === root) return [...entries, { name: "linked_work", isDirectory: () => false }];
    return [...entries, "page_003.md"];
  };
  fs.lstat = (file) => file === page(3) ? Promise.resolve({ isSymbolicLink: () => true }) : real.lstat(file);
  fs.readFile = (file, ...args) => {
    if (file === page(3)) {
      blocked++;
      return Promise.reject(new Error("Fixture guard blocks this read"));
    }
    return real.readFile(file, ...args);
  };
  await check("The importer skips link entries before any file read", async () => {
    const result = await loadV1Records(root);
    assert.equal(blocked, 0, "A page link must not reach readFile");
    assert.deepEqual(result.warnings, ["work/page_003.md is a link. The file is skipped."]);
    assert.deepEqual(result.records, baselineRows.records);
    assert.equal(result.ignored, 2);
  });
} finally {
  Object.assign(fs, real);
  await fs.rm(root, { recursive: true, force: true });
}
done();
