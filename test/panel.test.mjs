// The Red Eye panel: its look comes from a token stylesheet (the app's
// Tailwind build never scans an extension), slider values sit on their step,
// and help lives in tooltips, never in the panel. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { List, ListRow, Row, Section, Text, byText, element, findAll, mount, pointer, rig, tokens } from "./support/rig.mjs";

const GEO = (i) => `redeye.correct.uReGeo${i}`;
const PAR = (i) => `redeye.correct.uRePar${i}`;

const sliders = (tree) => Object.fromEntries(findAll(tree, (n) => typeof n.props.label === "string" && "step" in n.props).map((n) => [n.props.label, n.props]));

const classNames = (tree) => findAll(tree, (n) => typeof n.props.className === "string").map((n) => n.props.className);

const rows = (tree) => findAll(tree, (n) => n.type === ListRow);

function selecting(paramBag) {
  const r = rig({ paramBag });
  const panel = r.panel();
  rows(panel())[0].props.onClick();
  return { ...r, panel };
}

test("puts the selected correction's size on the slider's 0.1 step", () => {
  const { panel } = selecting({ [GEO(0)]: [0.4, 0.3, 0.0237, 0.0237] });
  assert.equal(sliders(panel()).Size.value, 2.4);
});

test("puts a typed default size on the slider's 0.1 step", () => {
  const r = rig({ settings: { size: 2.37 } });
  assert.equal(sliders(r.panel()()).Size.value, 2.4);
});

test("styles the panel from a token stylesheet, with no Tailwind classes", () => {
  const r = rig({ paramBag: { [GEO(0)]: [0.4, 0.3, 0.02, 0.02] } });
  const css = r.stylesheets.get("redeye.styles");
  assert.ok(css, "registers redeye.styles");
  assert.ok(css.includes(tokens.surface2), `uses ${tokens.surface2}`);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.doesNotMatch(css, /redeye-(spot|on|name|remove|list|status)\b/, "leaves the rows to the kit");
  for (const rule of css.split("\n").filter((l) => l.includes("{") && !l.startsWith("html.sl-larger-text"))) {
    assert.match(rule, /^:where\(/, `${rule} stays at zero specificity so a restyling sheet wins`);
  }
  const names = classNames(r.panel()());
  assert.ok(names.length > 0);
  for (const name of names) {
    for (const part of name.split(" ").filter(Boolean)) assert.match(part, /^redeye-/, `${part} is the extension's own class`);
  }
});

test("lists the corrections as the kit's rows, the selected one marked", () => {
  const { panel } = selecting({ [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [GEO(1)]: [0.6, 0.3, 0.02, 0.02] });
  const tree = panel();
  const [list] = findAll(tree, (n) => n.type === List);
  assert.equal(list.props.ariaLabel, "Corrections");
  assert.deepEqual(rows(list).map((n) => [n.props.label, n.props.selected, n.props.visible]), [["Eye 1", true, true], ["Eye 2", false, true]]);
  assert.equal(rows(tree)[1].props.removeLabel, "Remove Eye 2");
});

test("a row's click selects its correction and holds the canvas", () => {
  const { panel, canvas } = selecting({ [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [GEO(1)]: [0.6, 0.3, 0.02, 0.02] });
  rows(panel())[1].props.onClick();
  assert.ok(canvas.held);
  assert.deepEqual(rows(panel()).map((n) => n.props.selected), [false, true]);
});

test("a row's switch hides its correction and records the edit", () => {
  const r = rig({ paramBag: { [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [PAR(0)]: [0.4, 0.9, 0.55, 1] } });
  const panel = r.panel();
  rows(panel())[0].props.onToggleVisible();
  assert.equal(r.develop.getState().paramBag[PAR(0)][3], 0);
  assert.equal(rows(panel())[0].props.visible, false);
  assert.equal(r.commits.length, 1);
});

test("a row's remove clears its correction and the selection", () => {
  const { panel, develop, commits } = selecting({ [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [GEO(1)]: [0.6, 0.3, 0.02, 0.02] });
  rows(panel())[0].props.onRemove();
  assert.deepEqual(develop.getState().paramBag[GEO(0)], [0, 0, 0, 0]);
  assert.deepEqual(rows(panel()).map((n) => [n.props.label, n.props.selected]), [["Eye 1", false]]);
  assert.equal(commits.length, 1);
});

test("drops its stylesheet on deactivate", () => {
  const r = rig();
  r.deactivate();
  assert.equal(r.stylesheets.has("redeye.styles"), false);
});

test("shows the count in the kit's small muted text instead of a red limit line", () => {
  const bag = {};
  for (let i = 0; i < 8; i++) bag[GEO(i)] = [0.1 * i + 0.05, 0.3, 0.02, 0.02];
  const r = rig({ paramBag: bag });
  const tree = r.panel()();
  const [count] = findAll(tree, (n) => n.type === Text);
  assert.ok(count);
  assert.equal(count.props.tone, "muted");
  assert.equal(count.props.size, "xs");
  assert.deepEqual(count.children, ["8/8 corrections"]);
  assert.doesNotMatch(r.stylesheets.get("redeye.styles"), /redeye-count|sl-larger-text|font-size/, "the kit carries the type");
  assert.deepEqual(findAll(tree, (n) => n.children.some((c) => typeof c === "string" && /limit/i.test(c))), []);
});

function blankPhoto() {
  globalThis.createImageBitmap = async () => ({ width: 40, height: 30, close() {} });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return { drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) };
    }
  };
  return [{ id: "p", thumbnailBlob: {} }];
}

test("finding nothing says so in a notice and leaves the advice to the Auto-detect tooltip", async () => {
  const r = rig({ photos: blankPhoto() });
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  const tree = panel();
  assert.deepEqual(r.notices, [{ message: "No new red eyes found.", tone: "info" }]);
  assert.deepEqual(findAll(tree, (n) => n.children.some((c) => typeof c === "string" && /red eyes found|sensitivity|click an eye/i.test(c))), []);
  assert.match(byText(tree, r.Button, "Auto-detect").props.title, /sensitivity/);
});

test("Auto-detect with no photo open warns in a notice", async () => {
  const r = rig();
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  assert.deepEqual(r.notices, [{ message: "Open a photo in Develop first.", tone: "warning" }]);
});

function full() {
  const bag = {};
  for (let i = 0; i < 8; i++) bag[GEO(i)] = [0.1 * i + 0.05, 0.3, 0.02, 0.02];
  return bag;
}

test("Auto-detect at the limit warns in a notice", async () => {
  const r = rig({ paramBag: full(), photos: blankPhoto() });
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  assert.deepEqual(r.notices, [{ message: "Limit reached (8 corrections).", tone: "warning" }]);
});

test("a click on empty canvas at the limit warns in a notice and adds nothing", () => {
  const r = rig({ paramBag: full() });
  byText(r.panel()(), r.Button, "Correct").props.onClick();
  const render = mount(r.canvas.held.overlay, { rect: { x: 0, y: 0, w: 1000, h: 1000 } });
  render();
  const el = element();
  render().props.onPointerDown(pointer(el, 100 + 500 * 1.25, 50 + 800 * 1.25));
  assert.deepEqual(r.notices, [{ message: "Limit reached (8 corrections).", tone: "warning" }]);
  assert.equal(r.commits.length, 0);
});

test("repeated clicks at the limit keep one warning up, not a pile", () => {
  const r = rig({ paramBag: full() });
  byText(r.panel()(), r.Button, "Correct").props.onClick();
  const render = mount(r.canvas.held.overlay, { rect: { x: 0, y: 0, w: 1000, h: 1000 } });
  render();
  const el = element();
  for (let i = 0; i < 3; i++) render().props.onPointerDown(pointer(el, 100 + 500 * 1.25, 50 + 800 * 1.25));
  assert.equal(r.notices.length, 3);
  assert.equal(r.shown.size, 1);
});

test("a new notice replaces the last one, as the old status line did", async () => {
  const r = rig({ paramBag: full(), photos: blankPhoto() });
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  assert.equal(r.shown.size, 1);
});

test("puts the count in the head row with the buttons, as Heal does", () => {
  const r = rig({ paramBag: { [GEO(0)]: [0.4, 0.3, 0.02, 0.02] } });
  const tree = r.panel()();
  const [head] = findAll(tree, (n) => n.type === Row && findAll(n.children, (c) => c.type === Text).length > 0);
  assert.ok(head, "a row holds the count");
  assert.ok(byText(head, r.Button, "Correct"));
  assert.ok(byText(head, r.Button, "Auto-detect"));
  assert.deepEqual(findAll(head, (n) => n.type === Text)[0].children, ["1/8 corrections"]);
});

test("heads the sliders with what they edit: the new-correction defaults or the selected correction", () => {
  const r = rig({ paramBag: { [GEO(0)]: [0.4, 0.3, 0.02, 0.02] } });
  const panel = r.panel();
  const title = () => findAll(panel(), (n) => n.type === Section)[0]?.props.title;
  assert.equal(title(), "New correction defaults");
  rows(panel())[0].props.onClick();
  assert.equal(title(), "Editing correction");
});

test("takes the limit warning down once a correction is gone", () => {
  const r = rig({ paramBag: full() });
  const panel = r.panel();
  byText(panel(), r.Button, "Correct").props.onClick();
  const render = mount(r.canvas.held.overlay, { rect: { x: 0, y: 0, w: 1000, h: 1000 } });
  render();
  render().props.onPointerDown(pointer(element(), 100 + 500 * 1.25, 50 + 800 * 1.25));
  panel();
  assert.equal(r.shown.size, 1);
  r.develop.getState().setDynParams({ [GEO(7)]: [0, 0, 0, 0] });
  panel();
  assert.equal(r.shown.size, 0);
});

// A 1000 px square photo of skin holding one eye: a 20 px red pupil in a 30 px
// brown iris, inside the white of the eye.
function eyePhoto() {
  const W = 1000, H = 1000, cx = 500, cy = 500;
  globalThis.createImageBitmap = async () => ({ width: W, height: H, close() {} });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        drawImage() {},
        getImageData: () => {
          const data = new Uint8ClampedArray(W * H * 4);
          for (let y = 0, p = 0; y < H; y++) {
            for (let x = 0; x < W; x++, p += 4) {
              const d = Math.hypot(x - cx, y - cy);
              const rgb = d <= 20 ? [200, 40, 40] : d <= 30 ? [95, 70, 50] : d <= 45 ? [235, 230, 225] : [214, 164, 132];
              data.set([...rgb, 255], p);
            }
          }
          return { data, width: W, height: H };
        },
      };
    }
  };
  return [{ id: "p", thumbnailBlob: {} }];
}

test("Auto-detect sizes a red pupil's disc to the pupil, not the brown iris around it", async () => {
  const r = rig({ photos: eyePhoto() });
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  const [cx, cy, radius] = r.develop.getState().paramBag[GEO(0)];
  assert.ok(Math.abs(cx - 0.5) < 0.002 && Math.abs(cy - 0.5) < 0.002, `centred on the pupil: ${cx}, ${cy}`);
  assert.ok(radius > 0.02 && radius < 0.03, `inside the iris: ${radius}`);
});

test("a typed size past the slider's track is held to its 0.2-10% range", () => {
  const { panel, develop } = selecting({ [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [GEO(1)]: [0.6, 0.3, 0.02, 0.02] });
  const radius = () => develop.getState().paramBag[GEO(0)][2];
  sliders(panel()).Size.onChange(15);
  assert.equal(radius(), 0.1);
  sliders(panel()).Size.onChange(0.05);
  assert.equal(radius(), 0.002);
  sliders(panel()).Size.onChange(-1);
  assert.equal(radius(), 0.002);
  assert.equal(rows(panel()).length, 2, "the correction stays in the list");
});

test("a typed default size past the slider's track is held to its range", () => {
  const r = rig();
  const panel = r.panel();
  sliders(panel()).Size.onChange(15);
  assert.deepEqual(r.setSettings.at(-1), ["size", 10]);
  sliders(panel()).Size.onChange(-1);
  assert.deepEqual(r.setSettings.at(-1), ["size", 0.2]);
});

test("typed darken, desaturate and feather values are held to 0-100", () => {
  const { panel, develop } = selecting({ [GEO(0)]: [0.4, 0.3, 0.02, 0.02], [PAR(0)]: [0.4, 0.9, 0.55, 1] });
  sliders(panel()).Darken.onChange(150);
  sliders(panel()).Desaturate.onChange(-20);
  sliders(panel()).Feather.onChange(300);
  assert.deepEqual(develop.getState().paramBag[PAR(0)], [1, 0, 1, 1]);
  const r = rig();
  sliders(r.panel()()).Darken.onChange(-5);
  assert.deepEqual(r.setSettings.at(-1), ["darken", 0]);
});

// The same eye with a warmer brown iris (purity about 0.42) round an 18 px
// pupil whose red fades toward its rim.
function warmIrisPhoto() {
  const W = 1000, H = 1000, cx = 500, cy = 500;
  globalThis.createImageBitmap = async () => ({ width: W, height: H, close() {} });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        drawImage() {},
        getImageData: () => {
          const data = new Uint8ClampedArray(W * H * 4);
          for (let y = 0, p = 0; y < H; y++) {
            for (let x = 0; x < W; x++, p += 4) {
              const d = Math.hypot(x - cx, y - cy);
              const t = d / 18;
              const rgb = d <= 18 ? [200 - 50 * t, 40 + 30 * t, 40 + 15 * t] : d <= 30 ? [125, 73, 46] : d <= 45 ? [235, 230, 225] : [214, 164, 132];
              data.set([...rgb.map(Math.round), 255], p);
            }
          }
          return { data, width: W, height: H };
        },
      };
    }
  };
  return [{ id: "p", thumbnailBlob: {} }];
}

test("Auto-detect stops at a warm brown iris too", async () => {
  const r = rig({ photos: warmIrisPhoto() });
  const panel = r.panel();
  await byText(panel(), r.Button, "Auto-detect").props.onClick();
  const [cx, cy, radius] = r.develop.getState().paramBag[GEO(0)];
  assert.ok(Math.abs(cx - 0.5) < 0.002 && Math.abs(cy - 0.5) < 0.002, `centred on the pupil: ${cx}, ${cy}`);
  assert.ok(radius > 0.018 && radius < 0.03, `inside the iris: ${radius}`);
});

// One eye on skin: a pupil coloured by `pupil(t)`, t running 0 at its centre to
// 1 at its 18 px rim, inside a warm brown iris and the white of the eye.
function faintEyePhoto(pupil) {
  const W = 1000, H = 1000, cx = 500, cy = 500;
  globalThis.createImageBitmap = async () => ({ width: W, height: H, close() {} });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        drawImage() {},
        getImageData: () => {
          const data = new Uint8ClampedArray(W * H * 4);
          for (let y = 0, p = 0; y < H; y++) {
            for (let x = 0; x < W; x++, p += 4) {
              const d = Math.hypot(x - cx, y - cy);
              const rgb = d <= 18 ? pupil(d / 18) : d <= 30 ? [125, 73, 46] : d <= 45 ? [235, 230, 225] : [214, 164, 132];
              data.set([...rgb.map(Math.round), 255], p);
            }
          }
          return { data, width: W, height: H };
        },
      };
    }
  };
  return [{ id: "p", thumbnailBlob: {} }];
}

const pupilDisc = async (r) => {
  await byText(r.panel()(), r.Button, "Auto-detect").props.onClick();
  return r.develop.getState().paramBag[GEO(0)];
};

test("Auto-detect finds a faint pink-red pupil and stops at the warm iris", async () => {
  const [cx, cy, radius] = await pupilDisc(rig({ photos: faintEyePhoto(() => [200, 120, 110]) }));
  assert.ok(Math.abs(cx - 0.5) < 0.002 && Math.abs(cy - 0.5) < 0.002, `centred on the pupil: ${cx}, ${cy}`);
  assert.ok(radius > 0.018 && radius < 0.03, `inside the iris: ${radius}`);
});

test("a fading pupil's disc reaches its pink rim", async () => {
  const fade = (t) => [210 - 40 * t, 80 + 20 * t, 72 + 23 * t];
  const [, , radius] = await pupilDisc(rig({ photos: faintEyePhoto(fade) }));
  assert.ok(radius > 0.021 && radius < 0.03, `covers the rim, inside the iris: ${radius}`);
});

test("a higher detection sensitivity finds a fainter red eye", async () => {
  const faint = () => [203, 132, 123];
  assert.equal(await pupilDisc(rig({ photos: faintEyePhoto(faint) })), undefined, "too faint at the default");
  const [cx, , radius] = await pupilDisc(rig({ settings: { sensitivity: 100 }, photos: faintEyePhoto(faint) }));
  assert.ok(Math.abs(cx - 0.5) < 0.002 && radius > 0.018 && radius < 0.03, `found at 100: ${cx}, ${radius}`);
});

test("the Correct button is outlined while off and filled as Done, like Heal's", () => {
  const r = rig();
  const panel = r.panel();
  assert.equal(byText(panel(), r.Button, "Correct").props.variant, "secondary");
  byText(panel(), r.Button, "Correct").props.onClick();
  assert.equal(byText(panel(), r.Button, "Done").props.variant, "primary");
});

test("titles its Preferences section with the extension's name, not its id", () => {
  const r = rig();
  assert.deepEqual(r.settingsSections.map((c) => c.title), ["Red Eye Correction"]);
});
