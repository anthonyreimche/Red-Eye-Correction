// The GPU stage's contract with the host. On process version 2 the host clips a
// display stage that declares no space to [0, 1] ahead of its block, outside its
// own gate, for as long as it is registered, so every photo would be clipped
// while the extension is enabled. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStage } from "../dist/index.js";

// The source as the host's GLSL preprocessor leaves it for a photo at
// `version`: the `#if SL_PROCESS_VERSION >= n` branches resolved and the
// directive lines gone.
function forVersion(src, version) {
  const taking = [];
  const out = [];
  for (const line of src.split("\n")) {
    const open = /^\s*#if SL_PROCESS_VERSION >= (\d+)\s*$/.exec(line);
    if (open) taking.push(version >= Number(open[1]));
    else if (/^\s*#else\s*$/.test(line)) taking.push(!taking.pop());
    else if (/^\s*#endif\s*$/.test(line)) taking.pop();
    else if (taking.every(Boolean)) out.push(line);
  }
  assert.deepEqual(taking, [], "balanced #if");
  return out.join("\n");
}

test("declares the display's own space, so the host adds no clip outside the gate", () => {
  assert.deepEqual(buildStage().space, { encoding: "perceptual" });
});

// On process version 2 the image stays full range: the redness test reads a
// clipped copy, but every pixel keeps its own value unless the correction mixes
// into it, the catchlight inside the disc included.
test("never writes a clipped value back into the image", () => {
  const helpers = forVersion(buildStage().helpers, 2);
  assert.doesNotMatch(helpers, /\bc\s*=\s*clamp\(c\b/, "reSpot doesn't clip c in place");
  const copy = helpers.match(/vec3 (\w+) = clamp\(c, 0\.0, 1\.0\);/);
  assert.ok(copy, "reSpot reads redness from a clipped copy");
  assert.match(helpers, new RegExp(`redness = ${copy[1]}\\.r - max\\(${copy[1]}\\.g, ${copy[1]}\\.b\\)`));
  assert.match(helpers, /vec3 fixedCol = c;/, "the correction starts from the full-range pixel");
  assert.match(helpers, /return mix\(c, fixedCol, eff\);/, "and mixes into it");
  for (const guard of ["if (par.w < 0.5) return c;", "if (radius <= 0.0) return c;", "if (dist > 1.0) return c;", "if (w <= 0.0) return c;", "if (eff <= 0.0) return c;"]) {
    assert.ok(helpers.includes(guard), `${guard} returns the pixel untouched`);
  }
});

// Process version 1 photos keep the correction they were edited with, which
// clipped every pixel inside a spot's disc in place before judging its redness.
test("clips the pixel in place on process version 1, as before the range fix", () => {
  const { helpers } = buildStage();
  const v1 = forVersion(helpers, 1);
  assert.match(v1, /if \(w <= 0\.0\) return c;\n\s*c = clamp\(c, 0\.0, 1\.0\);\n\s*vec3 cd = c;\n\s*float redness = cd\.r/);
  const before = forVersion(helpers, 2).replace(
    /  vec3 cd = clamp\(c, 0\.0, 1\.0\);[^\n]*\n  float redness = cd\.r - max\(cd\.g, cd\.b\);/,
    "  c = clamp(c, 0.0, 1.0);\n  float redness = c.r - max(c.g, c.b);",
  ).replaceAll("cd.", "c.");
  const squash = (s) => s.replace(/\/\/.*$/gm, "").replace(/\s+/g, " ").trim();
  const asBefore = v1.replace(/^\s*vec3 cd = c;\n/m, "").replace(/\bcd\b/g, "c");
  assert.notEqual(squash(before), squash(forVersion(helpers, 2)));
  assert.equal(squash(asBefore), squash(before));
});

test("gives version 3 the version 2 path, one directive per line", () => {
  const { helpers } = buildStage();
  assert.ok(helpers.includes("#if SL_PROCESS_VERSION >= 2"));
  assert.equal(forVersion(helpers, 3), forVersion(helpers, 2));
  for (const line of helpers.split("\n").filter((l) => l.trim().startsWith("#"))) {
    assert.match(line, /^(#if SL_PROCESS_VERSION >= 2|#else|#endif)$/);
  }
});

test("needs Safelight 3.2.11, the first that reads its translations (and has the kit's list rows, from 3.2.9)", () => {
  const manifest = JSON.parse(readFileSync(new URL("../safelight.json", import.meta.url), "utf8"));
  assert.equal(manifest.minAppVersion, "3.2.11");
});

test("goes dormant while every correction slot's geometry is empty", () => {
  const stage = buildStage();
  const keys = Array.from({ length: 8 }, (_, i) => `uReGeo${i}`);
  assert.deepEqual(Object.keys(stage.dormantWhen).sort(), [...keys].sort());
  for (const k of keys) assert.deepEqual(stage.dormantWhen[k], [0, 0, 0, 0]);
  const declared = new Map(stage.uniforms.map((u) => [u.key, u.default]));
  for (const [k, v] of Object.entries(stage.dormantWhen)) assert.deepEqual(declared.get(k), v, `${k} is declared with that default`);
});

// The weight reSpot gives a pixel's correction, run in JS from the shader's own
// lines between the clipped copy and redMask, for an 8-bit RGB triple.
function redMaskOf(rgb) {
  const helpers = forVersion(buildStage().helpers, 2);
  const start = helpers.indexOf("  float redness");
  const end = helpers.indexOf("\n", helpers.indexOf("  float redMask"));
  const body = helpers
    .slice(start, end)
    .replace(/\/\/.*$/gm, "")
    .replace(/\bfloat\b/g, "const")
    .replace(/\bcd\.([rgb])\b/g, (_, ch) => `cd[${"rgb".indexOf(ch)}]`);
  const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const run = new Function("cd", "smoothstep", "max", "min", "clamp", `${body}\nreturn redMask;`);
  return run(rgb.map((v) => v / 255), smoothstep, Math.max, Math.min, (x, a, b) => Math.min(b, Math.max(a, x)));
}

test("leaves skin and a brown iris inside a disc alone", () => {
  for (const rgb of [[214, 164, 132], [180, 120, 90], [225, 150, 125], [95, 70, 50], [120, 80, 60], [125, 73, 46]]) {
    assert.equal(redMaskOf(rgb), 0, `${rgb} is left alone`);
  }
});

test("still corrects a red pupil fully", () => {
  for (const rgb of [[200, 40, 40], [160, 30, 35], [190, 70, 60], [120, 30, 30]]) {
    assert.equal(redMaskOf(rgb), 1, `${rgb} is corrected`);
  }
});

// A faint red eye is pink-red, its red barely ahead of green and blue, so its
// purity (0.35 to 0.48) overlaps a warm iris's. What sets it apart is hue: its
// green and blue sit level, where a brown iris or skin leans to orange.
test("corrects a faint pink-red pupil fully, its rim included", () => {
  for (const rgb of [[200, 120, 110], [200, 104, 95], [210, 80, 72], [170, 100, 95], [203, 132, 123], [203, 118, 109]]) {
    assert.equal(redMaskOf(rgb), 1, `${rgb} is corrected`);
  }
});

test("leaves warm brown and hazel irises alone", () => {
  for (const rgb of [[140, 90, 50], [150, 95, 70], [110, 70, 55], [160, 110, 80]]) {
    assert.equal(redMaskOf(rgb), 0, `${rgb} is left alone`);
  }
});
