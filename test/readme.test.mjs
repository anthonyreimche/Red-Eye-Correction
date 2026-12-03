// The README describes the extension as the app shows it. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const readme = read("README.md");
const manifest = JSON.parse(read("safelight.json"));

test("installs from the manifest's repository", () => {
  assert.ok(readme.includes(`\`${manifest.repository}\``), manifest.repository);
  assert.doesNotMatch(readme, /owner\/safelight-redeye/);
});

test("names the panel and its buttons as the app shows them", () => {
  assert.ok(readme.includes(`**${manifest.name}** panel`), manifest.name);
  assert.doesNotMatch(readme, /Auto-detect all/);
  assert.doesNotMatch(readme, /previous version/i);
});
