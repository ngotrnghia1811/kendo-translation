// VW174: server-free tests. Save only inside the fixture. Read Translator defaults and validation source, not its settings.
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { checker, htmlText, installAppHooks } from "./vw-test-kit.mjs";

const app = path.resolve(import.meta.dirname, "..");
const unit = await fs.realpath(process.env.VW174_UNIT);
assert.match(unit, /\/opencode\/r\d+\/VW174$/);
assert.ok(app.startsWith(`${unit}/`));
assert.equal(await fs.realpath(process.env.TMPDIR), path.join(unit, "tmp"));
assert.equal(process.env.HOME, path.join(unit, "tmp/home"));
globalThis.fetch = async () => { throw new Error("Network is disabled in VW174 tests."); };
installAppHooks(app, "/settings/run");
const require = createRequire(path.join(app, "package.json"));
const { createElement: h } = require("react");
const { renderToStaticMarkup: render } = require("react-dom/server");
const S = await import("../lib/settings-schema.ts");
const J = await import("../lib/settings-json.ts");
const L = await import("../lib/settings-layout.ts");
const P = await import("../lib/model-picker-rules.ts");
const O = await import("../lib/oc2-models-rules.ts");
const { readSettings, saveSettings } = await import("../lib/settings-run.ts");
const { readBookSettings, saveBookSettings } = await import("../lib/book-settings.ts");
const { default: RunSettingsForm } = await import("../components/RunSettingsForm.tsx");
const { default: BookSettingsForm } = await import("../components/BookSettingsForm.tsx");
const { check, done } = checker();

const opus = "claude-7f6d8610/claude-opus-5-5", sonnet = "claude-7f6d8610/claude-sonnet-5-5", haiku = "claude-7f6d8610/claude-haiku-5-5";
const sol = "openai/gpt-6.2-sol", sol61 = "openai/gpt-6.1-sol", luna = "openai/gpt-6-luna";
const alias = "claude/claude-opus-5-5", gemini = "gemini-web/4-hydrogen";
const roles = [
  ["reference_diff_critic", "Reference diff critic", opus, "high"],
  ["critique_grouper", "Critique grouper", sonnet, "high"],
  ["critique_group_check_judge", "Critique group check judge", sonnet, "high"],
  ["prompt_rewrite_optimizer", "Prompt rewrite optimizer", opus, "medium"],
  ["prompt_audit_judge", "Prompt audit judge", sonnet, "high"],
];
const retries = [
  ["ladder_judges_1", "Judges ladder step 1", alias, "medium"],
  ["ladder_judges_2", "Judges ladder step 2", "claude/claude-haiku-5-5", "xhigh"],
  ["ladder_judges_3", "Judges ladder step 3", sol61, "high"],
  ["ladder_optimizer_1", "Optimizer ladder step 1", "claude/claude-fable-5-2", "low"],
  ["ladder_optimizer_2", "Optimizer ladder step 2", "claude/claude-sonnet-5-5", "high"],
  ["ladder_optimizer_3", "Optimizer ladder step 3", sol61, "medium"],
  ["parse_fallback", "Parse fallback", haiku, "high"],
  ["page_box_fallback", "Page box fallback", haiku, "high"],
  ["page_box_backup_gemini_web", "Gemini web page box backup", gemini, "high"],
  ["page_box_backup_sol", "Sol page box backup", sol, "high"],
  ["page_box_backup_luna", "Luna page box backup", luna, "high"],
  ["qa3_sol_first", "QA_3 first retry", sol, "xhigh"],
];
const rows = [...roles.map(([id, ...rest]) => [`other_models.${id}`, ...rest]), ...retries.map(([id, ...rest]) => [`retry_models.${id}`, ...rest])];
const pairs = rows.flatMap(([id, , model, effort]) => [[`${id}.model`, model], [`${id}.variant`, effort]]);
const oldGroups = ["N", "Model and effort per level", "Box critic model", "Jobs and book jobs", "Critic mode", "Memory and link constants", "Call timeout and retries"];
const roleKey = "other_models.critique_grouper.model", retryKey = "retry_models.qa3_sol_first.variant";
const t2 = "/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-translator";
const py = path.join(t2, "data/scripts/translator");
const tmp = await fs.mkdtemp(path.join(unit, "tmp/vw174-"));
const config = path.join(tmp, "config"), data = path.join(tmp, "data");
const yamlFile = path.join(config, "translator-models.yaml"), settingsFile = path.join(config, "translator-settings.json");
const book = "ki_breath_full_clean", bookDir = path.join(config, "book-settings"), bookFile = path.join(bookDir, `${book}.json`);
const write = (file, doc) => fs.writeFile(file, JSON.stringify(doc));
const nested = (key, value) => key.split(".").reduceRight((next, part) => ({ [part]: next }), value);
const count = (text, str) => text.split(str).length - 1;

try {
  await fs.mkdir(config); await fs.mkdir(data);
  for (const name of ["translator-models.yaml", "translator-settings.defaults.json"]) await fs.copyFile(path.join(t2, "config", name), path.join(config, name));
  process.env.VIEWER_CONFIG = path.join(tmp, "viewer.config.json");
  await write(process.env.VIEWER_CONFIG, { translatorConfigDir: config, translatorDataDir: data, monitor: true });
  const defaults = JSON.parse(await fs.readFile(path.join(config, "translator-settings.defaults.json"), "utf8"));
  const snap = await readSettings();
  await check("real TR129 defaults load with 55 keys", () => {
    assert.equal(snap.error, null);
    assert.equal(Object.keys(snap.defaults).length, 55);
  });
  const values = [true, false, null, [], {}, "", "bad value", -1, 0, 1.5, 99999];
  const shapes = [
    { other_models: [] }, { other_models: null }, { other_models: { unknown_role: {} } },
    { other_models: { critique_grouper: null } }, { other_models: { critique_grouper: { unknown: 1 } } },
    { other_models: { critique_grouper: { model: "x" } } }, { retry_models: { parse_fallback: { variant: "" } } },
    { retry_models: { qa3_sol_first: { model: `${sol}\n` } } }, { retry_models: { unknown_row: {} } }, defaults,
  ];
  const cases = [...pairs.flatMap(([key, good]) => [good, ...values].map((value) => nested(key, value))), ...shapes];
  const python = String.raw`
import ast,json,re,sys,types
def nodes(source, names, funcs=()):
    tree=ast.parse(open(source,encoding='utf8').read())
    return [n for n in tree.body if (isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in names for t in n.targets)) or (isinstance(n,ast.FunctionDef) and n.name in funcs)]
def load(source, names, env, funcs=()):
    exec(compile(ast.Module(body=nodes(source,names,funcs),type_ignores=[]),source,'exec'),env)
config={'re':re}
load(sys.argv[2],{'MODEL_ID_RE'},config)
env={'json':json,'re':re,'SettingsError':ValueError,'C':types.SimpleNamespace(MODEL_ID_RE=config['MODEL_ID_RE'])}
load(sys.argv[1],set('SCHEMA FILE_NAME CRITIC_MODES LEVELS VARIANT_RE TOP_KEYS GROUPS KEY_ORDER RETIRED_KEYS OTHER_ROLES LADDER_ROWS RETRY_CONSTANTS RETRY_ROWS MODEL_FIELDS OTHER_KEYS RETRY_KEYS START_MODEL_KEYS'.split()),env,{'_is_int','check_value','flatten'})
out=[]
for doc in json.load(sys.stdin):
    try: out.append({'value':env['flatten'](doc)})
    except ValueError as e: out.append({'error':str(e)})
print(json.dumps({'keys':env['KEY_ORDER'],'cases':out},ensure_ascii=False))
`;
  const run = spawnSync("python3", ["-B", "-c", python, path.join(py, "settings.py"), path.join(py, "config.py")], { input: JSON.stringify(cases), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const expected = JSON.parse(run.stdout);
  await check("55 fields in Python order and eight groups in Viewer order", () => {
    assert.equal(S.FIELDS.length, 55);
    assert.deepEqual(S.GROUPS, [...oldGroups, "Other models"]);
    assert.deepEqual(S.KEY_ORDER, expected.keys);
  });
  await check(`Python parity: ${cases.length} values, errors and shapes`, () => {
    cases.forEach((doc, i) => {
      let actual;
      try { actual = { value: S.validateSettings(doc) }; } catch (e) { actual = { error: e.message }; }
      assert.deepEqual(actual, expected.cases[i], JSON.stringify(doc));
    });
  });
  await check("5 roles and 12 retry rows with agreed titles, labels and real defaults", () => {
    assert.equal(L.otherRoleRows().length, 5); assert.equal(L.retryRows().length, 12);
    const actual = [...L.otherRoleRows(), ...L.retryRows()];
    assert.deepEqual(actual.map((row) => [row.id, row.title, snap.defaults[row.model.key], snap.defaults[row.variant.key]]), rows);
    assert.deepEqual(actual.flatMap(({ model, variant }) => [model, variant]).map(({ key, group, kind, label }) => [key, group, kind, label]),
      rows.flatMap(([id, title]) => [[`${id}.model`, 7, "model", `${title} model`], [`${id}.variant`, 7, "variant", `${title} effort`]]));
  });
  await check("new keys nest and report the next list or book start", () => {
    const flat = Object.fromEntries(pairs);
    assert.deepEqual(S.validateSettings(S.nestSettings(flat)), flat);
    assert.deepEqual(S.diffSettings({}, flat).map(({ key, effect }) => [key, effect]), pairs.map(([key]) => [key, "Next list or book start"]));
  });
  await check("global save writes both pairs and history, and rejects an unchanged draft", async () => {
    try {
      const draft = { other_models: { critique_grouper: { model: opus } }, retry_models: { qa3_sol_first: { variant: "high" } } };
      const saved = await saveSettings(draft, null);
      const file = JSON.parse(await fs.readFile(settingsFile, "utf8"));
      assert.deepEqual(file.other_models, draft.other_models);
      assert.deepEqual(file.retry_models, draft.retry_models);
      assert.deepEqual(saved.history[0].changes.map(({ key, effect }) => [key, effect]), [[roleKey, "Next list or book start"], [retryKey, "Next list or book start"]]);
      await assert.rejects(() => saveSettings(draft, saved.sha1), { message: "No changes to save." });
    } finally { await fs.rm(settingsFile, { force: true }); }
  });
  await check("old file keeps its 21 overrides and uses the 34 new defaults", async () => {
    try {
      const { other_models, retry_models, ...old } = defaults;
      assert.ok(other_models && retry_models);
      await write(settingsFile, old);
      const before = await fs.readFile(settingsFile, "utf8");
      const current = await readSettings();
      assert.equal(current.error, null);
      assert.equal(Object.keys(current.overrides).length, 21);
      assert.deepEqual(pairs.map(([key]) => [key, current.defaults[key]]), pairs);
      assert.equal(await fs.readFile(settingsFile, "utf8"), before);
    } finally { await fs.rm(settingsFile, { force: true }); }
  });
  const yaml = await fs.readFile(yamlFile, "utf8");
  const modelLine = /(^  critique-grouper:\n(?:^ {4}(?!model:)[^\n]*\n)*^ {4}model:)[^\n]*/m;
  await check("a role default follows the YAML model", async () => {
    assert.match(yaml, modelLine);
    try {
      await fs.writeFile(yamlFile, yaml.replace(modelLine, `$1 ${opus}`));
      const changed = await readSettings();
      assert.equal(changed.error, null);
      assert.equal(changed.defaults[roleKey], opus);
    } finally { await fs.writeFile(yamlFile, yaml); }
  });
  await check("an empty YAML role model keeps the defaults file value", async () => {
    try {
      await fs.writeFile(yamlFile, yaml.replace(modelLine, "$1"));
      const changed = await readSettings();
      assert.equal(changed.error, null);
      assert.equal(changed.defaults[roleKey], sonnet);
    } finally { await fs.writeFile(yamlFile, yaml); }
  });
  await check("book settings use the existing source labels and save retry keys", async () => {
    await fs.mkdir(bookDir);
    try {
      const overrides = { other_models: { critique_grouper: { model: opus } } };
      await write(bookFile, overrides);
      const before = await readBookSettings(book);
      assert.equal(before.error, null); assert.equal(before.global_error, null);
      const role = before.effective.find(({ key }) => key === roleKey);
      const retry = before.effective.find(({ key }) => key === retryKey);
      assert.deepEqual([role.source, role.value, role.globalValue], ["this book", opus, sonnet]);
      assert.deepEqual([retry.source, retry.globalIsDefault, retry.value], ["global", true, "xhigh"]);
      const saved = await saveBookSettings(book, { ...overrides, retry_models: { qa3_sol_first: { variant: "high" } } }, before.sha1);
      assert.equal(saved.overrides[retryKey], "high");
      assert.equal(saved.history[0].changes[0].key, retryKey);
    } finally { await fs.rm(bookDir, { recursive: true, force: true }); }
  });
  await check("stored efforts include role and retry rows and empty model pick keeps the draft", () => {
    const flat = { [roleKey]: sol, "other_models.critique_grouper.variant": "medium", "retry_models.qa3_sol_first.model": sol, [retryKey]: "xhigh" };
    assert.deepEqual(L.storedEffortsFor(sol, [flat]), ["medium", "xhigh"]);
    for (const key of [roleKey, "retry_models.qa3_sol_first.model"]) {
      const unchanged = L.pickModel(flat, key, "", () => undefined, []);
      assert.equal(unchanged.draft, flat); assert.equal(unchanged.changed, false); assert.equal(unchanged.reset, false);
    }
  });
  const global = render(h(RunSettingsForm, { initialText: J.stringifySettingsJson(snap) }));
  const bookHtml = render(h(BookSettingsForm, { slug: book, title: null, initialText: J.stringifySettingsJson(await readBookSettings(book)) }));
  for (const [name, html, prefix] of [["global", global, ""], ["book", bookHtml, "book-"]]) {
    await check(`${name} form shows each new row and field once in the last group`, () => {
      const section = html.slice(html.lastIndexOf(`id="${prefix}group-7"`));
      assert.match(section, /8\. Other models/);
      assert.match(section, />Roles</); assert.match(section, />Retry and backup models</);
      assert.equal(count(section, "data-pair="), 17);
      for (const [id] of rows) {
        assert.equal(count(section, `data-pair="${id}"`), 1, id);
        for (const field of ["model", "variant"]) assert.equal(count(html, `id="${prefix}${id}.${field}"`), 1, `${id}.${field}`);
      }
    });
  }
  await check("global navigation lists eight groups", () => {
    assert.equal(count(global.match(/<nav[^>]*aria-label="Settings groups"[^>]*>.*?<\/nav>/s)[0], 'href="#group-'), 8);
  });
  await check("17 default buttons show current model IDs and the Translator effort values", () => {
    assert.equal(snap.oc2.status, "ok");
    const catalog = O.catalogOf(snap.oc2);
    const buttons = global.match(/<button\b[^>]*>.*?<\/button>/gs);
    for (const [id, title, model, effort] of rows) {
      const modelButton = buttons.find((text) => text.includes(`id="${id}.model"`));
      const effortButton = buttons.find((text) => text.includes(`id="${id}.variant"`));
      assert.ok(modelButton?.includes(`title="Model ID: ${model}"`), id);
      assert.equal(htmlText(modelButton).trim().replace(/\s*▾$/, ""), P.buttonText(model, catalog), id);
      assert.ok(effortButton, id);
      const text = htmlText(effortButton).trim().replace(/\s*▾$/, "");
      if (model === gemini) {
        assert.equal(text, "no effort choice");
        const row = global.match(/<tr[^>]*data-pair="retry_models.page_box_backup_gemini_web"[^>]*>.*?<\/tr>/s)[0];
        assert.ok(/data-thinking-stored="true"[^>]*>stored: high</.test(row));
      } else assert.match(text, new RegExp(`^Thinking:\\s*(?:${effort}${effort === "xhigh" ? "|extra high" : ""})\\b`, "i"), id);
      console.log(`PAIR ${title} | ${model} | ${htmlText(modelButton).trim().replace(/\s*▾$/, "")} | ${text}${model === gemini ? " (stored: high)" : ""}`);
    }
    assert.equal(catalog.byId.has(alias), false);
    const after = P.buildSections([...snap.models, snap.defaults["retry_models.ladder_judges_1.model"], sol], [], [], alias, catalog);
    assert.ok(after.some(({ key, rows: found }) => key === "outside" && found.some(({ id, outside }) => id === alias && outside)));
  });
  await check("API routes match every byte of the pre-edit archive", async () => {
    const get = async (root) => {
      const list = (await fs.readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
      return Object.fromEntries(await Promise.all(list.map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name);
        return [path.relative(root, file), createHash("sha256").update(await fs.readFile(file)).digest("hex")];
      })));
    };
    assert.deepEqual(await get(path.join(app, "app/api")), await get(path.join(unit, "archive/app/api")));
  });
} finally { await fs.rm(tmp, { recursive: true, force: true }); }
done();
