# Ultra Tier Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an opt-in "Ultra" graphics tier to `/studio`, drawn by Obscura, a WebGPU engine written for the project. It renders in HDR with physical units and computes live global illumination (irradiance probes traced through a BVH).

**Architecture:** three.js stays the scene description (built by today's code). Obscura reads the scene graph each frame and draws it with its own WGSL passes: G-buffer, direct light, probe GI, traced reflections, volumetrics, TAA, exposure, bloom and output. Objects with custom three.js shaders that Obscura doesn't translate are drawn by the existing WebGL renderer into an offscreen layer and depth-composited. A bridge (`lib/studio/scene/ultra.js`) holds every studio-specific choice.

**Tech Stack:** WebGPU, WGSL, three.js r185 (scene graph and maths only), Next.js 16 pages router, `node --test`, Playwright Chromium with `--enable-unsafe-webgpu` (SwiftShader).

**Spec:** `docs/superpowers/specs/2026-12-17-ultra-tier-engine-design.md`

## Global Constraints

- Obscura code under `lib/obscura/` knows nothing about the studio; studio choices live in `lib/studio/scene/ultra.js`.
- Pure maths is CommonJS (`module.exports`) and node-tested; WGSL lives in CommonJS string modules under `lib/obscura/shaders/` so node can check its assembly.
- GPU modules are loaded only via `import()` when Ultra starts. No new runtime dependencies.
- Units: lux, nits, candela, EV100. Tone curve: Khronos PBR Neutral.
- `initialTier` never returns `ultra`. Ultra is chosen under Graphics (only when `navigator.gpu` gives an adapter) or with `?tier=ultra`.
- Every Obscura failure (no adapter, validation error at startup, device loss) leaves the studio on High with an announcement.
- First person is the default walking view on every tier.
- Lower tiers render exactly as before.

## Review Focus

- Choosing Ultra on a browser without WebGPU (or with `?tier=ultra` there): the menu must not offer it and the URL must fall back to the normal initial tier, with no error.
- Switching tiers back and forth (Ultra → Light → Ultra) mid-walk: canvases swap cleanly, no leaked GPU device, the room keeps responding.
- Resizing and opening a side panel (camera view offset) on Ultra: the projection must match three.js's, or picking and the drawn room disagree.
- Night switch and the reading lamp on Ultra: the bounced light must follow within about two seconds, not stay at day values.
- The foreign layer when nothing foreign is in view: no copy, no WebGL draw, no cost.

---

### Task 1: Ultra in the tier table, first person by default

**Files:**
- Modify: `lib/studio/quality.js`, `components/studio/StudioHud.js`, `pages/studio.js`, `scripts/studioHallChecks.js`
- Test: `tests/studioUltraTier.test.js`

**Interfaces:**
- Produces: `TIERS.ultra` = High's fields plus `{ id: "ultra", label: "Ultra", engine: "obscura" }`; `TIER_ORDER = ["low", "medium", "high", "ultra"]`; `lowerTier("ultra") === "high"`; `resolveRequestedTier(search: string, initial: string, webgpu: boolean) -> string`.

- [ ] Test: `TIERS.ultra.engine === "obscura"`; `initialTier` over all option combinations never returns `"ultra"`; `lowerTier("ultra") === "high"`; `resolveRequestedTier("?tier=ultra", "high", true) === "ultra"`, `(..., false) === "high"`, `("?tier=bogus", "medium", true) === "medium"`.
- [ ] Implement in `quality.js`. In `pages/studio.js` start `avatarView` false, apply `resolveRequestedTier` once WebGPU availability is known (`navigator.gpu?.requestAdapter()`), and pass `webgpu` to the HUD, which lists Ultra only when true. Flip the Hall check's camera assertion.
- [ ] `npm test` passes; commit.

### Task 2: Pure engine maths

**Files:**
- Create: `lib/obscura/bvh.js`, `lib/obscura/probes.js`, `lib/obscura/units.js`, `lib/obscura/camera.js`
- Test: `tests/obscuraBvh.test.js`, `tests/obscuraProbes.test.js`, `tests/obscuraUnits.test.js`, `tests/obscuraCamera.test.js`

**Interfaces:**
- `buildBvh(positions: Float32Array /* 9 floats per triangle */, { leafSize = 4, bins = 16 } = {}) -> { nodes: ArrayBuffer /* 32 B: min.xyz, u32 a; max.xyz, u32 count */, order: Uint32Array, nodeCount }`. Interior: `count = 0`, left child is the next node, `a` = right child. Leaf: `a` = first index into `order`.
- `intersectBvh(bvh, positions, origin, dir, tMax) -> { t, triangle, u, v } | null` (reference traversal the WGSL mirrors) and `intersectBrute(...)` with the same result.
- `createProbeGrid({ min: [x,y,z], max: [x,y,z], spacing: [sx,sy,sz] }) -> { counts, origin, spacing, total }`, `probeIndex(grid, [i,j,k])`, `probeCoord(grid, index)`, `octEncode([x,y,z]) -> [u,v]`, `octDecode([u,v]) -> [x,y,z]`, `sphericalFibonacci(i, n) -> [x,y,z]`, `probeAtlas(grid, interior) -> { width, height, origin(index) -> [x,y] }` (interior texels plus a one-texel border).
- `ev100FromAverageLuminance(L)`, `exposureFromEv100(ev)`, `candelaFromLumens(lm, solidAngle = 4π)`, `spotSolidAngle(outerHalfAngle)`, `sunIlluminance(elevation, { turbidity = 3 }) -> { lux, color: [r,g,b] }` (Kasten–Young air mass), `srgbToLinear(c)`.
- `halton(index, base)`, `jitter(frame, width, height) -> [dx, dy]` (clip space, 16-sample Halton(2,3)), `projectionFromCamera({ fov, aspect, near, zoom, view }) -> Float32Array(16)` reversed-Z infinite, honouring three.js `camera.view` offsets.
- [ ] Tests: 200 random rays through random triangle soups agree with brute force (same triangle, `t` within 1e-5); SAH cost ≤ median split on the same soup; octahedral round trip error < 1e-4 over 1000 directions; Fibonacci set has no pair closer than 0.5× expected spacing; probe index round trip; `ev100FromAverageLuminance(0.125) === 0` within 1e-9 (ISO 100, K 12.5); `sunIlluminance(8.44°).lux` between 25 000 and 45 000 and redder than at 60°; projection maps a point on the near plane to depth 1 and infinity to 0, and matches three.js's x/y for a camera with a view offset.
- [ ] Implement; tests pass; commit.

### Task 3: Device, resources and the G-buffer

**Files:**
- Create: `lib/obscura/index.js`, `lib/obscura/device.js`, `lib/obscura/resources.js`, `lib/obscura/sceneSync.js`, `lib/obscura/passes/gbuffer.js`, `lib/obscura/shaders/common.js`, `lib/obscura/shaders/gbuffer.js`
- Test: `tests/obscuraShaders.test.js`

**Interfaces:**
- `createObscura({ canvas, hooks }) -> Promise<Engine>`; `Engine.setScene(scene, bridge)`, `Engine.render(camera, { dt, night, time, still }) -> { settled }`, `Engine.resize(width, height, pixelRatio)`, `Engine.stats()`, `Engine.dispose()`, `Engine.lost: Promise<string>`.
- `bridge`: `{ classify(object) -> "native"|"foreign"|"hidden", isStatic(object), castsWhenHidden(object), light(light) -> { kind, color, intensity, range, radius, cosOuter, cosInner } | null, sun() -> { direction, color, illuminance }, emissive(material) -> nits, sky() -> { panorama, night, time, dayNits, nightNits } }`.
- Shader modules export `{ code, entryPoints: [...] , bindings: [...] }`.
- [ ] Test: every shader module's `code` contains each declared entry point and `@group/@binding` pair, and `common.js` helpers are included once.
- [ ] Implement: geometry interleaving with `version` tracking and geometry groups; textures (`copyExternalImageToTexture` honouring `flipY` and colour space, mip chain by blit); materials translated from Standard/Physical/Basic into one storage array, one bind group per material; objects array with current and previous matrices; GPU skinning; G-buffer targets as in the spec; reversed-Z with jitter.
- [ ] Commit.

### Task 4: Sun shadow, direct light, sky and output

**Files:**
- Create: `lib/obscura/passes/shadow.js`, `lib/obscura/passes/lighting.js`, `lib/obscura/passes/output.js`, `lib/obscura/shaders/sky.js`, `lib/obscura/shaders/lighting.js`, `lib/obscura/shaders/output.js`

**Interfaces:**
- One sun shadow map fitted to the scene bounds as seen from the sun (4096 × 2048, depth32float), re-rendered when the sun or a casting dynamic object moves. (Changed from the spec's cascades: the sun is low and the studio enclosed, so one fitted map gives under a centimetre a texel; it also serves the GI rays.)
- `skyRadiance(dir) -> vec3<f32>` in WGSL: the lake panorama port of `lakeside.js`, in nits.
- [ ] Implement PCSS with the sun's angular radius, analytic GGX/Lambert for every local light with three.js's distance falloff and spot cone, emissive, sky for empty pixels, exposure from a fixed EV for now, PBR Neutral, sRGB output.
- [ ] Commit.

### Task 5: The foreign layer and the studio bridge

**Files:**
- Create: `lib/studio/scene/ultra.js`, `lib/obscura/passes/foreign.js`
- Modify: `lib/studio/scene/index.js`

**Interfaces:**
- `createUltra({ renderer, scene, camera, host, layout, lighting, shared, hooks }) -> { start() -> Promise<void>, active, render(dt, still) -> boolean, resize(w, h, dpr), stop(), dispose() }`.
- [ ] Classification: Standard/Physical/Basic meshes native; the lake sky native (as `skyRadiance`); shafts, floor and foot contact hidden; ShaderMaterial meshes, points, lines and sprites foreign. Foreign pass: static batches to WebGL depth (layer 2, colour off), foreign objects (layer 1) over it, canvas copied with `copyExternalImageToTexture`, composited with linearisation and a gain; skipped when no foreign object's bounding sphere is in the frustum.
- [ ] `index.js`: Ultra renders with High's WebGL settings until `start()` resolves, then hides the WebGL canvas and shows Obscura's. Any rejection, validation error or `lost` returns to High through `onTierChange(next, "auto")`.
- [ ] Browser check `scripts/studioUltraChecks.js`: Ultra starts with no uncaptured WebGPU error, walking, picking and the night switch work, screenshot saved. Commit.

### Task 6: BVH on the GPU and probe GI

**Files:**
- Create: `lib/obscura/passes/gi.js`, `lib/obscura/shaders/trace.js`, `lib/obscura/shaders/probes.js`, `lib/obscura/triangles.js`

**Interfaces:**
- `packTriangles(meshes, materials) -> { positions: Float32Array, records: Uint32Array }` (albedo from the texture footprint pyramid, emissive in nits, double-sided flag); the BVH from Task 2, built in slices that yield to the page.
- WGSL `traceRay(origin, dir, tMax) -> Hit`, `shadowRay(origin, dir, tMax) -> bool`, `sampleIrradiance(p, n, v) -> vec3<f32>`.
- [ ] Probe grid 0.5 m over the studio bounds; 96 rays a probe; a rotating share of probes a frame; irradiance 8×8 and distance 16×16 octahedral atlases with borders; hysteresis 0.97 (0 for the first update); relocation and classification. Lighting pass adds `albedo × irradiance × AO`, with AO from a half-resolution screen-space pass applied to indirect light only. Local-light shadows by one traced ray per pixel (ratio estimator) with temporal and spatial denoise; rays also test capsules the bridge derives from Chrisw's bones each frame (`bridge.capsules() -> Float32Array /* a.xyz, radius, b.xyz, 0 */`).
- [ ] Browser check: lamp off dims the room's indirect light; probe stats report active and inactive counts. Commit.

### Task 7: Reflections and glass

**Files:**
- Create: `lib/obscura/passes/reflections.js`, `lib/obscura/shaders/reflections.js`, `lib/obscura/passes/transparent.js`

- [ ] Half-resolution GGX VNDF rays for roughness < 0.55, shaded like probe rays, temporal accumulation and roughness-aware filter, split-sum DFG. Forward pass for transparent materials (glass, cover glass, glows) after lighting. Commit.

### Task 8: Camera: TAA, histogram exposure, bloom, volumetrics, HDR display

**Files:**
- Create: `lib/obscura/passes/taa.js`, `lib/obscura/passes/exposure.js`, `lib/obscura/passes/bloom.js`, `lib/obscura/passes/volumetrics.js`, matching shader modules

- [ ] TAA as specified; 256-bin histogram metering with trimmed mean and asymmetric adaptation; energy-conserving bloom; half-resolution sun in-scattering through the shadow map; lit dust; `rgba16float` extended canvas when `(dynamic-range: high)` matches. Commit.

### Task 9: Documentation, screenshots, full checks

**Files:**
- Modify: `docs/studio.md`, `README.md` (one line), `docs/screenshots/studio/` (new comparison image)

- [ ] `npm test`, `npm run build`, the existing studio browser checks, the Ultra check. Capture High vs Ultra by day and night. Document the tier, the engine, the units, the checks and the known limits. Commit, push, open a draft PR.
