# SafeLight Red Eye Correction

A dedicated, **heal-style** red-eye tool for [SafeLight](https://github.com/anthonyreimche/SafeLight). It draws interactive correction rings right on the photo — click an eye, drag to size, tune each one — and fixes it on the GPU by neutralizing the red glow while preserving the white catchlight.

Corrections are non-destructive: they render live, undo/redo with the normal edit history, and bake into exports. They are **not** masks — they don't appear in the Masks panel and don't count toward the app's 8-mask limit.

## Install

Extensions panel (**View ▸ Extensions**) → enter `anthonyreimche/Red-Eye-Correction-for-Safelight` (or the github.com URL). No restart needed.

## Use

Open a photo in **Develop**. The **Red Eye Correction** panel docks in the right rail.

- **Auto-detect** — scans the photo for compact, strongly red blobs and corrects each one.
- **Correct / Done** — toggles the on-canvas tool (or press **Esc** to finish). While active:
  - **Click** an eye to drop a correction (it auto-sizes to the pupil if detection finds one there).
  - **Drag** while placing to set the radius by hand.
  - **Drag a ring** to move it; **drag its edge** to resize.
  - The brush shortcuts (**[** / **]** size, **Shift+[** / **Shift+]** feather) set the size and feather new corrections take.
- In the list, the eye icon (◉ / ○) hides/shows a correction, and ✕ removes it.
- Select a correction (click its ring or list row) to tune **Size**, **Darken**, **Desaturate**, and **Feather** under *Editing correction*. With nothing selected, the same sliders sit under *New correction defaults* and set what new corrections take.

Pan/zoom stays live while correcting: hold **Space** or **Ctrl/⌘** and drag to pan, tap to toggle 100%↔fit. The rings are anchored to the image, so they track it as you pan and zoom.

Up to **8** corrections per photo.

## How the correction works

Each correction is a feathered disc, stored as a single radius in image-height units and made a true circle on screen by aspect-correcting against the decoded buffer in the shader, so it stays round at any crop, zoom, or orientation. On the GPU, every pixel inside the disc is weighted by how *red* it is (`r − max(g, b)`), how *purely* red (that lead as a share of `r`) and how far it leans toward orange (green ahead of blue), so only the red-eye glow, faint pink-red included, is touched — the white catchlight, skin and a brown iris inside the disc are left alone. Affected pixels get their red channel pulled down toward the green/blue average (killing the glow), are desaturated toward neutral, and darkened to a natural pupil. The corrections live as the GPU stage's uniform values in the per-photo edit, which is why they survive undo/redo and export automatically.

## How detection works

The photo is decoded (RAW falls back to the cached thumbnail), downscaled to the analysis resolution, and scored per pixel for red dominance (`r² / (g² + b² + floor)`, gated so red must clearly lead green/blue). Two thresholds (hysteresis) drive a flood fill: strongly red pixels seed each blob and weaker ones let it grow out to the full pupil rim. Both must be red rather than orange, so a blob takes in a faint pink-red pupil but stops at a brown or hazel iris, warm or cool, and at skin. The central white catchlight is folded back into the blob so the disc reads as solid, then blobs are filtered by size and roundness. Each surviving blob is scored by its mean redness, roundness, and how much **skin** frames it (a ring sampled just outside the blob) — so red cloth, logos, or brake lights are rejected — and blobs that **pair up** like real eyes (similar size, roughly level, a few diameters apart) get a confidence bonus. The ranked, overlap-deduplicated result powers both **Auto-detect** and the click-to-auto-size placement.

## Extension settings (⚙ in the Extensions panel)

| Setting | Default | Effect |
|---|---|---|
| Detection sensitivity | 60 | Higher finds fainter red eyes; risks false positives |
| Min / max pupil size | 0.3% / 4% | Accepted blob radius, as % of image height |
| Max detections per run | 6 | Cap per Auto-detect click (≤ 8) |
| Default size | 2% | Radius of a fresh correction before drag/auto-size |
| Default feather / desaturation / darken | 40 / 90 / 55 | Applied to new corrections |
| Analysis resolution | 1200 px | Long edge for scanning; lower = faster |
| Add history step after detect | on | Commits an undoable snapshot |

Settings apply live — no reload.

## Languages

From 2.3.0, on Safelight 3.2.11 or newer, the panel, its notices and the extension settings follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step name stays in English, because it is saved with the edit.

## Repo layout

- `safelight.json` — manifest
- `locales/` — the translations, keyed by the English text
- `dist/index.js` — the ESM bundle (hand-written, dependency-free; React, components, and stores come from the `SafelightAPI`, so there is no build step). It contributes a GPU processing stage, a `develop-canvas-overlay` slot, and a panel.

Tag the repo with the `safelight-extension` topic to appear in the in-app browser.

## License

MIT
