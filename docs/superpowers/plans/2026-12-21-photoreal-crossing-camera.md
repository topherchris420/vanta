# Photoreal crossing, milestone 1: the camera — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Obscura finishes the boat deck's picture as a camera at night would: white-balanced to the lamps, highlights rolling off to white instead of clipping orange, exposed to keep lit surfaces, colour fading where only rods see, and fine grain where the camera adds gain.

**Architecture:** A pure module, `lib/obscura/film.js`, holds the maths (chromatic adaptation matrix, AgX curve reference, mesopic weight, grain sigma, highlight-protecting exposure) and is checked in node. The output shader gains a small uniform written from it. Everything is opt-in through a new bridge method, `bridge.camera()`, so the studio's Ultra tier draws exactly as before; the boat deck opts in.

**Tech Stack:** WebGPU/WGSL, three.js scene description, node:test, Playwright headless Chromium (SwiftShader) for pictures.

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md` (goal 1, order of work 1–2).

## Global Constraints

- The studio's Ultra tier must draw unchanged: no `bridge.camera` means identity white balance, the current PBR Neutral curve, no grain, no mesopic shift.
- HDR canvases (`frame.extra.z > 1`) keep the PBR Neutral curve; AgX is the SDR curve.
- Lamps: 2400 K, 16 cd (`lib/titanic/photometry.js`); exposure stays within EV100 −2.5 … 6.
- Pictures from `scripts/boatDeckBrowserChecks.js` views are the evidence; frame times on SwiftShader say nothing about real GPUs.

## Review Focus

1. A frame with nothing lit (looking at the open sea): the highlight rule must not push the exposure past EV100 max or produce NaN when the histogram is empty. Test in Task 2.
2. A lamp filling the frame (standing under one): exposure must not collapse to max; the protected percentile keeps the walls, not the bulb. Test in Task 2.
3. White balance must keep the illuminant white's luminance (no exposure jump when it turns on). Test in Task 1.
4. Grain must be zero for black pixels and finite for any input (no `sqrt` of 0 → Inf). Test in Task 1.
5. Studio unchanged: the output program with no camera uniform values set behaves as before (identity matrix, curve flag 0). Test in Task 3.

---

### Task 1: `lib/obscura/film.js`, the camera's maths

**Files:**
- Create: `lib/obscura/film.js`
- Test: `tests/obscuraFilm.test.js`

**Interfaces:**
- Produces:
  - `planckianXy(kelvin: number) -> [x, y]` (Kim et al. cubic spline, 1667–25000 K)
  - `whiteBalance({ kelvin, adaptation }) -> number[9]` row-major 3×3 on linear Rec.709, CAT16 von Kries with degree `adaptation` (0 = identity, 1 = full), scaled so the illuminant's white keeps its luminance.
  - `agx(rgb: number[3]) -> number[3]` display-linear, the minimal AgX (inset matrix, log2 window −12.47393…4.026069, 6th-order contrast polynomial, outset matrix, 2.2 power). `AGX_GAIN` maps the meter's average (exposed 1/9.6) to AgX's 0.18.
  - `mesopicWeight(nits: number) -> number` 1 at ≤ 0.005 nits, 0 at ≥ 5 nits, smooth in log10.
  - `scotopic(rgb: number[3]) -> number` Larson's Ys from linear Rec.709, normalised so D65 white gives its photopic Y.
  - `grainSigma(exposed: number, ev100: number) -> number` relative shot noise 1/sqrt(exposed·Q), Q = 20000·clamp(2^(ev100−7), 1/32, 1), capped at 0.25, 0 for exposed ≤ 0.
  - `cameraUniform(camera, ev100) -> Float32Array(16)` the output uniform: mat3x3f as three vec4 columns, then vec4(curve 0|1, AGX_GAIN or 1, grain 0|1, mesopic 0|1).

- [ ] **Step 1: Write the failing tests** — `whiteBalance({kelvin:2400, adaptation:1})` applied to `blackbody(2400)` (from `lib/titanic/astronomy.js`, luminance 1) gives each channel within 0.02 of 1; `adaptation:0` gives the identity; luminance of the illuminant white preserved within 1e-3 for 2400 K and 0.8; `agx([0,0,0])` < 0.01 each; `agx` of a bright orange `[400,120,20]` has min/max channel ratio > 0.8 (path to white); grey stays grey; `agx` monotonic on greys 1e-4…100; `mesopicWeight(0.001)===1`, `mesopicWeight(10)===0`, `mesopicWeight(0.07)` in (0.3,0.7); `scotopic` of D65 white equals its Y within 1e-3, of `blackbody(2400)` below 0.8; `grainSigma(0,…)===0`, `grainSigma(0.104, 10) < 0.01`, `grainSigma(0.104, -2)` in (0.03, 0.12), finite for 1e-30; `cameraUniform(null, 0)` is identity with flags 0.
- [ ] **Step 2: Run and see them fail** — `node --test tests/obscuraFilm.test.js` → fails, module missing.
- [ ] **Step 3: Implement `lib/obscura/film.js`** (CommonJS like `metering.js`).
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit.**

### Task 2: Exposure that keeps lit surfaces

**Files:**
- Modify: `lib/obscura/metering.js`, `lib/obscura/passes/exposure.js`, `lib/obscura/index.js` (`adaptExposure`)
- Modify: `lib/titanic/photometry.js` (`heldEv100(metered, highlight)`), `lib/titanic/game.js` bridge
- Test: `tests/obscuraMetering.test.js`, `tests/titanicBoatDeck.test.js`

**Interfaces:**
- Produces: `percentileLuminance(counts, share) -> number|null` in metering.js; the meter keeps `this.highlight` (nits at share 0.97) beside `this.metered`; `bridge.exposure(measured, state, { highlight })`; `protectedEv100(highlight, limit=0.6) -> ev` in photometry: the lowest EV at which `highlight` exposes to ≤ `limit` (exposed = L/(1.2·2^EV)); `heldEv100(metered, highlight)` = clamp(max(metered+bias, protectedEv100(highlight))).

- [ ] **Step 1: Failing tests** — `percentileLuminance` of an all-black histogram is null; of a histogram with 99 % weight at 1 nit and 1 % at 1000 nits at share 0.97 is ≈ 1 nit (lamp ignored); `heldEv100(-3, null)` = −2.5 (clamp, no NaN); `heldEv100(0, 20)` raises EV so 20 nits exposes ≤ 0.6; result never exceeds 6.
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Run, pass. Step 5: Commit.**

### Task 3: The output shader as a camera

**Files:**
- Modify: `lib/obscura/shaders/output.js` (binding 1:4 `camera: Camera` uniform; white balance before bloom mix; mesopic per pixel from nits = picture / frame.time.w; grain luminance-only, Box-Muller from `random2`; AgX when curve=1 and headroom ≤ 1, Neutral otherwise)
- Modify: `lib/obscura/passes/output.js` (uniform buffer, `setCamera(values: Float32Array)`), `lib/obscura/index.js` (write `cameraUniform(bridge.camera?.() ?? null, this.ev)` each frame)
- Modify: `lib/titanic/game.js` bridge `camera: () => ({ kelvin: 2400, adaptation: 0.8, curve: "agx", grain: true, mesopic: true })`
- Test: `tests/obscuraShaders.test.js` (bindings), `tests/obscuraFilm.test.js` (the WGSL AgX constants are the JS ones: generated from film.js)

- [ ] **Step 1: Failing test** — the output program declares 1:4; its WGSL contains film.js's AgX matrices and window (string check against exported constants).
- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm test` passes.**
- [ ] **Step 5: Pictures** — `npm run build`, serve `out/`, shoot port-boats, grand-entrance, rail-sea and the bandstand at 960×540 before and after; judge: lamps warm-white not orange, lit walls hold detail, windows not flat white, sea/sky near-neutral dark with faint grain.
- [ ] **Step 6: Tune** `adaptation`, `limit`, grain constants by the pictures; re-run tests. **Step 7: Commit.**

### Task 4: CI and PR

**Files:**
- Modify: `.github/workflows/boat-deck.yml` only if the fresh run hangs again (then: a per-step `timeout-minutes` on the walk).

- [ ] **Step 1:** Push the branch; open a draft PR that supersedes #125 with before/after pictures.
- [ ] **Step 2:** Subscribe to the PR; read the Boat deck check's pictures when it finishes.

## Later milestones (own plans when reached)

2. The bandstand slice (band GLBs at the Godot positions, the letter, quiet beat, reaction, hymn shots, audio).
3. Skin, eyes and heads from the four faces (subsurface scattering pass, eye shading, Higgsfield for de-lit textures and head geometry).
4. Set detail and all-lamp lighting; windows with rooms behind.
5. The rest of the story; the studio's 1912 code opens the Obscura edition with Godot as the fallback.
