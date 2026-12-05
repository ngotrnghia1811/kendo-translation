// VW146 (round 161): server-free tests of the path check with one named outside folder (Q-A 3:6.1 "Viewer fix, then switch again").
// Why: <T2>/data/pilot-run moves to the external disk, and the data folder then holds a link to it. lib/safe-path.ts refused that link.
// The unit adds the optional key allowedDataRoots to viewer.config.json (lib/config.ts). lib/safe-path.ts resolveInside accepts a link whose
// real path is inside the real path of one named folder (lib/allowed-roots.ts). Every other refusal stays.
// Run: node scripts/vw146-test.mjs (from the app folder, TMPDIR set). The last line is "<n> passed, <m> failed".
// Made-up data only: made-up folders below TMPDIR. No server, no network, no PocketBase, and no read of /Volumes.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { checker, installAppHooks, madeUpRoot } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
installAppHooks(app);
const { check, done } = checker();

const SC = await import("../lib/scan-cache.ts");
const C = await import("../lib/config.ts");
const SP = await import("../lib/safe-path.ts");
const AR = await import("../lib/allowed-roots.ts");

// ---------------------------------------------------------------- made-up folders

const { base, root, w } = await madeUpRoot("vw146-");
const data = path.join(root, "data"); // the made-up Translator data folder
const A = path.join(root, "ext", "store"); // the made-up external folder that the owner names
await w("data/normal/file.json", { inside: true });
await w("ext/store/pilot-run/p1/run/summary.json", { status: "done" });
await w("ext/store/pilot-run/lists/s1.json", { list: 1 });
await w("ext/store-evil/secret.json", { secret: "evil sibling" });
await w("ext/other/secret.json", { secret: "other" });
await fs.symlink(path.join(root, "ext", "other"), path.join(A, "escape")); // a link inside A that leads out of A
const link = (name, target) => fs.symlink(target, path.join(data, name));

let n = 0;
/** Write a config file below `root` and return its path. */
async function cfg(body) {
  const file = path.join(root, `config-${++n}.json`);
  await fs.writeFile(file, typeof body === "string" ? body : JSON.stringify(body));
  return file;
}
async function withEnv(vars, fn) {
  const old = {};
  for (const [k, v] of Object.entries(vars)) {
    old[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}
const envOf = (file) => ({ VIEWER_CONFIG: file, VIEWER_RUN_SOURCE: undefined, VIEWER_POCKETBASE_URL: undefined, VIEWER_MONITOR: undefined });
/** Run `fn` with the config body, and empty caches of the real paths, so that no earlier case leaves an answer. */
async function withConfig(body, fn) {
  const file = await cfg(body);
  SC.clearRealBaseCache();
  AR.clearRealRootsCache();
  return withEnv(envOf(file), () => fn(file));
}
const leaves = (e) => e.name === "PathError" && /^Link leaves the data folder: /.test(e.message);

// ---------------------------------------------------------------- the key is optional

await check("no key: the config gives an empty list, and a link to an outside folder is refused as before", async () => {
  await link("link-none", path.join(A, "pilot-run"));
  await withConfig({ translatorDataDir: data }, async () => {
    const c = await C.loadConfig();
    assert.deepEqual([...c.allowedDataRoots], []);
    await assert.rejects(SP.resolveInside("link-none/p1/run/summary.json"), leaves);
    await assert.rejects(SP.resolveInside("link-none"), leaves);
    assert.equal(await SP.resolveInside("normal/file.json"), path.join(data, "normal/file.json"), "a file inside the data folder still resolves");
  });
});

await check("an empty list gives the same answer as no key", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [] }, async () => {
    await assert.rejects(SP.resolveInside("link-none/p1/run/summary.json"), leaves);
  });
});

// ---------------------------------------------------------------- the key names the outside folder

await check("key names the folder: a file, a nested folder, the link itself, and a new file below the link resolve", async () => {
  await link("pilot-run", path.join(A, "pilot-run"));
  await link("file-link.json", path.join(A, "pilot-run", "lists", "s1.json"));
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    const f = await SP.resolveInside("pilot-run/p1/run/summary.json");
    assert.equal(f, path.join(data, "pilot-run/p1/run/summary.json"), "the answer is the path below the data folder, not the real path");
    assert.deepEqual(JSON.parse(await fs.readFile(f, "utf8")), { status: "done" }, "the file reads through the link");
    assert.equal(await SP.resolveInside("pilot-run"), path.join(data, "pilot-run"));
    assert.equal(await SP.resolveInside("pilot-run/lists"), path.join(data, "pilot-run/lists"));
    assert.equal(await SP.resolveInside("pilot-run/p1/run"), path.join(data, "pilot-run/p1/run"));
    assert.equal(await SP.resolveInside("pilot-run/p1/run/missing.json"), path.join(data, "pilot-run/p1/run/missing.json"), "a path that does not exist yet is fine");
    assert.equal(await SP.resolveInside("file-link.json"), path.join(data, "file-link.json"), "a link to a file inside the folder resolves");
    assert.equal(await SP.resolveInside("pilot-run/p1/run/summary.json"), f, "the same answer again (warm caches)");
    assert.equal(await SP.resolveInside("normal/file.json"), path.join(data, "normal/file.json"));
  });
});

await check("key names the folder: an explicit root gets the same rule", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    assert.equal(await SP.resolveInside("pilot-run/p1", data), path.join(data, "pilot-run/p1"));
    await assert.rejects(SP.resolveInside("link-none/../../x", data), { name: "PathError" });
  });
  await withConfig({ translatorDataDir: data }, async () => {
    await assert.rejects(SP.resolveInside("pilot-run/p1", data), leaves, "no key, no exception, also with an explicit root");
  });
});

await check("key names the folder: the first call can come with a cold config cache and still gets the answer", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    SC.clearConfigCache();
    assert.equal(C.peekConfig(), null, "the config is not cached");
    assert.equal(await SP.resolveInside("pilot-run/p1", data), path.join(data, "pilot-run/p1"), "an explicit root does not load the config first");
  });
});

// ---------------------------------------------------------------- every other link is still refused

await check("key names folder A: a link to the sibling folder A-evil (same start of the name) is refused", async () => {
  await link("evil-dir", path.join(root, "ext", "store-evil"));
  await link("evil-file.json", path.join(root, "ext", "store-evil", "secret.json"));
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    await assert.rejects(SP.resolveInside("evil-dir/secret.json"), leaves);
    await assert.rejects(SP.resolveInside("evil-dir"), leaves);
    await assert.rejects(SP.resolveInside("evil-file.json"), leaves);
  });
});

await check("key names folder A: a link to a folder outside A, to the parent of A, and through a link inside A that leads out are refused", async () => {
  await link("other-dir", path.join(root, "ext", "other"));
  await link("parent-dir", path.join(root, "ext"));
  await link("via-escape", path.join(A, "escape"));
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    await assert.rejects(SP.resolveInside("other-dir/secret.json"), leaves);
    await assert.rejects(SP.resolveInside("parent-dir"), leaves, "the parent of A is not A");
    await assert.rejects(SP.resolveInside("parent-dir/other/secret.json"), leaves, "a file below the parent of A, outside A");
    assert.equal(await SP.resolveInside("parent-dir/store/pilot-run"), path.join(data, "parent-dir/store/pilot-run"), "the real path decides: this one is inside A");
    await assert.rejects(SP.resolveInside("via-escape/secret.json"), leaves, "the real path of the file is outside A");
    await assert.rejects(SP.resolveInside("via-escape"), leaves);
  });
});

await check("key names folder A: a link to a system folder is refused", async () => {
  await link("etc-link", "/etc");
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    await assert.rejects(SP.resolveInside("etc-link/hosts"), leaves);
  });
});

await check("key set: the text checks stay (empty, NUL, absolute, ../ escape, also into the named folder)", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    await assert.rejects(SP.resolveInside("../x"), (e) => e.name === "PathError" && /Path leaves the data folder/.test(e.message));
    await assert.rejects(SP.resolveInside("../ext/store/pilot-run"), (e) => e.name === "PathError" && /Path leaves the data folder/.test(e.message), "a ../ path into A is still a text escape");
    await assert.rejects(SP.resolveInside("normal/../../x"), { name: "PathError" });
    await assert.rejects(SP.resolveInside("/etc/passwd"), (e) => e.name === "PathError" && /Absolute paths/.test(e.message));
    await assert.rejects(SP.resolveInside(path.join(A, "pilot-run")), (e) => e.name === "PathError" && /Absolute paths/.test(e.message), "the absolute path of A is refused too");
    await assert.rejects(SP.resolveInside("a\0b"), (e) => e.name === "PathError" && /NUL/.test(e.message));
    await assert.rejects(SP.resolveInside(""), (e) => e.name === "PathError" && /Empty/.test(e.message));
    await assert.rejects(SP.resolveInside(undefined), { name: "PathError" });
  });
});

// ---------------------------------------------------------------- a folder that does not exist

await check("key names a folder that does not exist: the config loads, a link to elsewhere is refused, and a normal file resolves", async () => {
  await link("gone-link", path.join(root, "ext", "other"));
  const gone = path.join(root, "ext", "not-plugged-in");
  await withConfig({ translatorDataDir: data, allowedDataRoots: [gone] }, async () => {
    const c = await C.loadConfig();
    assert.deepEqual([...c.allowedDataRoots], [gone]);
    await assert.rejects(SP.resolveInside("gone-link/secret.json"), leaves);
    await assert.rejects(SP.resolveInside("pilot-run/p1"), leaves, "the link to A is refused when only the missing folder is named");
    assert.equal(await SP.resolveInside("normal/file.json"), path.join(data, "normal/file.json"));
  });
});

await check("a missing folder in the list does not hide a folder that exists", async () => {
  const gone = path.join(root, "ext", "not-plugged-in");
  await withConfig({ translatorDataDir: data, allowedDataRoots: [gone, A] }, async () => {
    assert.equal(await SP.resolveInside("pilot-run/p1"), path.join(data, "pilot-run/p1"));
    await assert.rejects(SP.resolveInside("gone-link/secret.json"), leaves);
  });
});

await check("a missing folder gives an empty answer that is kept 5 seconds, then the folder is found when it exists", async () => {
  const later = path.join(root, "ext", "later");
  await withConfig({ translatorDataDir: data, allowedDataRoots: [later] }, async () => {
    await assert.rejects(SP.resolveInside("gone-link/secret.json"), leaves);
    assert.deepEqual(AR.peekRealRoots(), [], "the missing folder gives no real path");
    await w("ext/later/x.json", {});
    assert.deepEqual(AR.peekRealRoots(), [], "the empty answer is kept for 5 seconds");
    assert.equal(AR.peekRealRoots(Date.now() + AR.REAL_ROOTS_TTL_MS + 1), null, "after the time limit the cache has no answer");
    assert.deepEqual(await AR.loadRealRoots(), [later], "a new read finds the folder");
    assert.deepEqual(AR.peekRealRoots(), [later]);
  });
});

// ---------------------------------------------------------------- bad values

await check("bad key values make the config load throw a clear error that names the key", async () => {
  const bad = [
    ["a string", "/Volumes/x"],
    ["an object", {}],
    ["a number", 5],
    ["true", true],
    ["null", null],
    ["an empty string", [""]],
    ["spaces", ["   "]],
    ["a relative path", ["relative/path"]],
    ["a dot path", ["./x"]],
    ["a number entry", [5]],
    ["a null entry", [null]],
    ["the disk root", ["/"]],
    ["one good and one relative entry", [A, "rel"]],
  ];
  for (const [label, value] of bad) {
    const file = await cfg({ translatorDataDir: data, allowedDataRoots: value });
    await withEnv(envOf(file), async () => {
      await assert.rejects(C.loadConfig(), (e) => e instanceof Error && /^viewer\.config\.json: the key allowedDataRoots /.test(e.message), label);
      assert.equal(C.peekConfig(), null, label + ": an error is not kept");
    });
  }
  // The error comes through resolveInside only when the link branch needs the roots: a path inside the data folder needs no roots.
  SC.clearRealBaseCache();
  AR.clearRealRootsCache();
  const file = await cfg({ translatorDataDir: data, allowedDataRoots: "bad" });
  await withEnv(envOf(file), async () => {
    await assert.rejects(SP.resolveInside("normal/file.json"), /allowedDataRoots/, "the config error shows at once, as for any bad key");
    assert.deepEqual(await AR.loadRealRoots(), [], "the helper fails closed: no roots");
  });
});

await check("good key values: each entry is resolved with path.resolve, and the list cannot be changed by a caller", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A + "/../store/", path.join(root, "ext", "other") + "/"] }, async () => {
    const c = await C.loadConfig();
    assert.deepEqual([...c.allowedDataRoots], [A, path.join(root, "ext", "other")]);
    assert.ok(Object.isFrozen(c.allowedDataRoots));
    const peek = C.peekConfig();
    assert.deepEqual([...peek.allowedDataRoots], [...c.allowedDataRoots]);
    assert.throws(() => peek.allowedDataRoots.push("/x"), TypeError, "the cached list is frozen");
    assert.deepEqual([...C.peekConfig().allowedDataRoots], [A, path.join(root, "ext", "other")]);
  });
});

await check("the other keys keep their values when the new key is set", async () => {
  await withConfig({ translatorDataDir: data, runSource: "files", monitor: false, allowedDataRoots: [A] }, async () => {
    const c = await C.loadConfig();
    assert.equal(c.translatorDataDir, data);
    assert.equal(c.runSource, "files");
    assert.equal(c.monitor, false);
    assert.equal(c.translatorConfigDir, path.join(root, "config"));
  });
});

// ---------------------------------------------------------------- the config cache and the real-path cache

await check("a changed config file shows at once: no key refuses the link, the key accepts it again", async () => {
  const file = await cfg({ translatorDataDir: data, allowedDataRoots: [A] });
  SC.clearRealBaseCache();
  AR.clearRealRootsCache();
  await withEnv(envOf(file), async () => {
    assert.equal(await SP.resolveInside("pilot-run/p1"), path.join(data, "pilot-run/p1"));
    await fs.writeFile(file, JSON.stringify({ translatorDataDir: data }));
    await assert.rejects(SP.resolveInside("pilot-run/p1"), leaves, "the key is gone: refused at once");
    await fs.writeFile(file, JSON.stringify({ translatorDataDir: data, allowedDataRoots: [A], monitor: true }));
    assert.equal(await SP.resolveInside("pilot-run/p1"), path.join(data, "pilot-run/p1"), "the key is back: accepted at once");
    await fs.writeFile(file, JSON.stringify({ translatorDataDir: data, allowedDataRoots: [path.join(root, "ext", "other")] }));
    await assert.rejects(SP.resolveInside("pilot-run/p1"), leaves, "another folder is named: the link to A is refused at once");
  });
});

await check("the real paths of the named folders are kept 5 seconds: the warm path reads no real path of the folder and has no promise", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async () => {
    await C.loadConfig();
    assert.equal(AR.peekRealRoots(), null, "nothing is cached before the first link read");
    assert.equal(AR.REAL_ROOTS_TTL_MS, 5000);
    const calls = [];
    const orig = fs.realpath;
    fs.realpath = (...a) => {
      calls.push(String(a[0]));
      return orig(...a);
    };
    try {
      await SP.resolveInside("pilot-run/p1/run/summary.json");
      assert.ok(calls.includes(A), "the first read asks the real path of the named folder");
      calls.length = 0;
      await SP.resolveInside("pilot-run/p1/run/summary.json");
      assert.ok(!calls.includes(A), "the second read does not: " + calls.join(" | "));
      assert.ok(calls.length >= 1, "the check of the file itself stays");
    } finally {
      fs.realpath = orig;
    }
    const peek = AR.peekRealRoots();
    assert.ok(Array.isArray(peek) && !(peek instanceof Promise), "peekRealRoots answers at once, with no promise");
    assert.deepEqual(peek, [A]);
    assert.equal(AR.peekRealRoots(Date.now() + AR.REAL_ROOTS_TTL_MS + 1), null, "5 seconds later the cache has no answer");
  });
});

await check("no key and a warm config: peekRealRoots gives an empty list with no disk read", async () => {
  await withConfig({ translatorDataDir: data }, async () => {
    assert.equal(AR.peekRealRoots(), null, "the config is not cached yet");
    await C.loadConfig();
    assert.deepEqual(AR.peekRealRoots(), []);
  });
});

await check("a config object cached before this unit has no key: it counts as an empty list and the link is refused (no TypeError)", async () => {
  await withConfig({ translatorDataDir: data, allowedDataRoots: [A] }, async (file) => {
    // The dev server can keep an old cached config (no key). The cache key is the file and three empty environment values (lib/config.ts configCacheKey).
    const old = { translatorDataDir: data, translatorConfigDir: "", runSource: "files", pocketbaseUrl: "http://127.0.0.1:1", monitor: true };
    SC.storeConfig([file, "", "", ""].join("\u0000"), SC.fileStamp(file), old);
    const hit = C.peekConfig();
    assert.ok(hit && !("allowedDataRoots" in hit), "the test setup: the cache holds the old shape");
    assert.deepEqual(AR.peekRealRoots(), []);
    assert.deepEqual(await AR.loadRealRoots(), []);
    await assert.rejects(SP.resolveInside("pilot-run/p1/run/summary.json"), leaves);
    assert.equal(await SP.resolveInside("normal/file.json"), path.join(data, "normal/file.json"));
  });
});

await check("isInsideRoots: equal or below, with the separator", () => {
  assert.equal(AR.isInsideRoots("/a/data", ["/a/data"]), true);
  assert.equal(AR.isInsideRoots("/a/data/x/y", ["/a/data"]), true);
  assert.equal(AR.isInsideRoots("/a/data-evil", ["/a/data"]), false);
  assert.equal(AR.isInsideRoots("/a/data-evil/x", ["/a/data"]), false);
  assert.equal(AR.isInsideRoots("/a/dat", ["/a/data"]), false);
  assert.equal(AR.isInsideRoots("/a", ["/a/data"]), false);
  assert.equal(AR.isInsideRoots("/a/data/x", []), false);
  assert.equal(AR.isInsideRoots("/b/x", ["/a/data", "/b"]), true);
});

// ---------------------------------------------------------------- the sources

await check("sources: resolveInside keeps its link check and asks the cache before it awaits, and the helper file holds the exports", async () => {
  const read = (rel) => fs.readFile(path.join(app, rel), "utf8");
  const safe = await read("lib/safe-path.ts");
  assert.ok(safe.includes("fs.realpath(probe)"), "the link check of each path is still in resolveInside");
  assert.ok(safe.includes('Link leaves the data folder: " + rel'), "the refusal message is the same");
  assert.ok(safe.includes("peekRealRoots() ??"), "the cache is asked first, with no await");
  assert.equal((safe.match(/export async function/g) ?? []).length, 2, "resolveInside and settingsFile: no new async function in the file");
  const roots = await read("lib/allowed-roots.ts");
  for (const name of ["peekRealRoots", "loadRealRoots", "isInsideRoots", "clearRealRootsCache"]) assert.ok(roots.includes(`export function ${name}`) || roots.includes(`export async function ${name}`), name);
  assert.ok(roots.includes("r + path.sep"), "the prefix check keeps the separator");
  const config = await read("lib/config.ts");
  assert.ok(config.includes("allowedDataRoots"));
});

await fs.rm(base, { recursive: true, force: true });
done();
