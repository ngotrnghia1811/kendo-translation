import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { checker, installAppHooks } from "./vw-test-kit.mjs";

installAppHooks(new URL("..", import.meta.url).pathname);
const sourcePath = process.argv[2];
const { panelCards, pairChip } = await import(sourcePath ? pathToFileURL(sourcePath).href : "../lib/htv-panel-cards.ts");
const { parseTl3Message } = await import("../lib/htv-panel.ts");
const { check, done } = checker();
const real = "page left_foot_full/p048 + left_foot_full/p049, pair P01, run 20261123T032400Z/20261123T113911Z-r41, split none, verdict PASS";
const titles = { left_foot_full: "The Left Foot", other: "Other Book" };
const cardOf = (source) => {
  const message = ["[BLOCK book_translation_memory]", "[PAIR]", `source: ${source}`, "ja: sample", "en: sample", "[END PAIR]", "[END BLOCK]"].join("\n");
  const fromParts = panelCards(parseTl3Message(message).blocks).flatMap((block) => block.cards).find((card) => card.kind === "pair");
  assert.ok(fromParts);
  return fromParts;
};

await check("A single page keeps its text, hover text, and link target", () => {
  const card = cardOf("page left_foot_full/p049, pair P02, run x, split none");
  assert.equal(card.chip, "left_foot_full/p049 · P02");
  assert.deepEqual(card.page, { slug: "left_foot_full", page: "p049" });
  assert.deepEqual(pairChip(card, titles), { text: "The Left Foot · p49 · P02", hover: "The Left Foot. Page ID left_foot_full/p049, pair P02." });
});
await check("The real joined source names both pages but no run or split", () => {
  const card = cardOf(real);
  assert.equal(card.chip, "left_foot_full/p048 + p049 · P01");
  assert.deepEqual(card.page, { slug: "left_foot_full", page: "p048" });
  assert.deepEqual(pairChip(card, titles), { text: "The Left Foot · p48 + p49 · P01", hover: "The Left Foot. Page IDs left_foot_full/p048 + left_foot_full/p049, pair P01." });
});
await check("Three pages keep the other book name and the first target", () => {
  const card = cardOf("page left_foot_full/p048 + left_foot_full/p049 + other/p005, pair P03");
  assert.equal(card.chip, "left_foot_full/p048 + p049 + other/p005 · P03");
  assert.equal(pairChip(card, titles).text, "The Left Foot · p48 + p49 + Other Book · p5 · P03");
  assert.deepEqual(card.page, { slug: "left_foot_full", page: "p048" });
});
await check("A source without a page keeps its raw text", () => {
  const card = cardOf("free text");
  assert.equal(card.page, null);
  assert.deepEqual(pairChip(card, titles), { text: "free text", hover: "" });
});
done();
