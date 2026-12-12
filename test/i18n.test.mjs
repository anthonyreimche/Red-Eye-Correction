// Red Eye in the interface's language (Safelight 3.2.11, #326). Its text is
// keyed by the English: the panel and its notices read it through api.i18n,
// and what it registers (the panel's title, Preferences ▸ Red Eye Correction)
// Safelight translates under the same keys. Every locale file translates every
// key the extension shows; en.json holds only the English plural forms. Undo's
// step name stays English, because it is saved with the edit. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { List, ListRow, Section, findAll, rig } from "./support/rig.mjs";

const ROOT = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("safelight.json", ROOT), "utf8"));
const locale = (code) => JSON.parse(readFileSync(new URL(`locales/${code}.json`, ROOT), "utf8"));
const forms = (message) => (typeof message === "string" ? [message] : Object.values(message));
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const GEO = (i) => `redeye.correct.uReGeo${i}`;
const SPOTS = { [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [GEO(1)]: [0.6, 0.3, 0.02, 0.02] };

/** Every key the source hands api.i18n as a literal: the notices are reached
 *  only through an analysis of the photo, so they are read from the source. */
function literalKeys() {
  const source = readFileSync(new URL(manifest.main, ROOT), "utf8");
  return [...source.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
}

/** Every key Red Eye shows: what it registers, what its panel asks for with
 *  no corrections, with some, and with one selected, and its notices. */
function shownKeys() {
  const keys = new Set([manifest.name, ...literalKeys()]);
  const r = rig({ paramBag: SPOTS });
  for (const p of r.panels) keys.add(p.title);
  for (const s of r.settingsSections) {
    keys.add(s.title);
    for (const f of s.fields) {
      keys.add(f.label);
      if (f.hint) keys.add(f.hint);
      for (const o of f.options ?? []) keys.add(o.label);
    }
  }
  const panel = r.panel();
  const tree = panel();
  findAll(tree, (n) => n.type === ListRow)[0].props.onClick();
  panel();
  rig().panel()();
  for (const k of r.asked) keys.add(k);
  return keys;
}

test("declares the languages it ships, and needs the Safelight that reads them", () => {
  const files = readdirSync(new URL("locales/", ROOT)).map((f) => f.replace(/\.json$/, "")).sort();
  assert.deepEqual([...manifest.languages.available].sort(), files);
  assert.equal(manifest.minAppVersion, "3.2.11");
});

test("translates every key it shows, in every language, with the same placeholders", () => {
  const keys = [...shownKeys()].sort();
  for (const code of manifest.languages.available.filter((c) => c !== "en")) {
    const table = locale(code);
    assert.deepEqual(keys.filter((k) => !(k in table)), [], `${code} is missing`);
    assert.deepEqual(Object.keys(table).filter((k) => !keys.includes(k)), [], `${code} has unused`);
    for (const k of keys) for (const form of forms(table[k])) assert.deepEqual(placeholders(form), placeholders(k), `${code} ${k}`);
  }
});

test("gives English only the plural forms of keys it shows", () => {
  const keys = shownKeys();
  for (const [k, message] of Object.entries(locale("en"))) {
    assert.ok(keys.has(k), k);
    assert.equal(typeof message, "object", k);
    for (const form of forms(message)) assert.deepEqual(placeholders(form), placeholders(k), k);
  }
});

test("labels the panel in the language in use, keeping its open state under the English title", () => {
  const fr = locale("fr");
  const r = rig({ paramBag: SPOTS, language: "fr", messages: fr });
  const panel = r.panel();
  const tree = panel();
  assert.equal(tree.props.id, "Red Eye");
  assert.equal(tree.props.title, fr["Red Eye"]);
  const labels = findAll(tree, (n) => typeof n.props.label === "string" && "step" in n.props).map((n) => n.props.label);
  assert.deepEqual(labels, [fr.Size, fr.Darken, fr.Desaturate, fr.Feather]);
  const [list] = findAll(tree, (n) => n.type === List);
  assert.equal(list.props.ariaLabel, fr.Corrections);
  assert.deepEqual(findAll(tree, (n) => n.type === ListRow).map((n) => n.props.label), ["Œil 1", "Œil 2"]);
  assert.equal(findAll(tree, (n) => n.type === Section)[0].props.title, fr["New correction defaults"]);
});

test("words its notices in the language in use, and keeps Undo's step name in English", async () => {
  const de = locale("de");
  const r = rig({ paramBag: SPOTS, language: "de", messages: de });
  const panel = r.panel();
  const detect = findAll(panel(), (n) => n.type === r.Button && n.children.includes(de["Auto-detect"]))[0];
  await detect.props.onClick();
  assert.deepEqual(r.notices, [{ message: de["Open a photo in Develop first."], tone: "warning" }]);
  findAll(panel(), (n) => n.type === ListRow)[0].props.onToggleVisible();
  assert.deepEqual(r.commits, ["Red eye"]);
});
