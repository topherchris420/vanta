# The Set Where the Camera Goes: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The boat deck's surfaces and windows stop reading as boxes: edges round off and catch the lamps, paint wears through at the edges, cabins are lit or dark one by one with rooms behind their glass, and the backlit close-up of John exposes for his face.

**Architecture:**
- **Bevels.** Each planar face's vertices carry their distances to up to four of the face's sharp convex edges, plus each edge's dihedral angle. The distance is affine across a flat face, so it interpolates exactly. The G-buffer turns the normal toward the edge within a fillet's width and darkens chipped paint there. No triangles are added, so the BVH, GI and shadows are unchanged.
- **Cabins.** The cabin windows get pane-local UVs and a per-pane seed. The G-buffer ray-casts a room behind each pane (interior mapping) and, by the seed, draws it dark, curtained, parted or open.
- **Close-ups.** The close-up opens 1.5 stops, as a camera's backlight compensation does.

**Tech Stack:** WebGPU/WGSL (Obscura), three.js 0.185 geometry, node:test.

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md` (goal 4: "Bevelled edges, worn paint over steel, soot, teak, brass; all 62 lamps lighting and shadowing; rooms seen through the windows").

## Global Constraints

- Static export; the game is `/boat-deck` plus `lib/` modules. Next.js 16.4: read `node_modules/next/dist/docs/` before touching page code (this plan touches none).
- Speed: 60 fps at 1080p on an RTX 3060 / M2 class GPU. Here it is measured only on SwiftShader, so any new pass or per-pixel loop is judged by its share of the GPU timings.
- Pictures from the headless check are the primary evidence. Each step is judged against what a camera at night on that deck would record.
- The Godot game's design, timing and text stay. Band seats are not moved.
- Units: metres and nits throughout. Light is in the material's nits (`userData.nits`).

## Review Focus

1. **Huge or degenerate faces.** The deck plane is 150 m long, and the set has zero-area triangles. Expect no NaN in distances or normals, and no bevel on a face with no sharp convex edge. Tests in Task 1 pin both.
2. **Grazing views and sub-pixel bevels.** Far away, a 4 mm fillet is under a pixel. Expect it widened to the pixel's footprint with its turn scaled down, never a flickering bright line. Task 2 pins the JS reference.
3. **Meshes with no bevel data.** Skinned cast, the sea and the studio scenes must draw exactly as before: distances default to far, so no turn. Task 2 pins the packing default.
4. **GI from windows.** With cabins dark at random, the traced scene must see the average they give off, not the curtains' old level. Task 4 pins `tracedShare`.
5. **Load time.** Bevelling 241k triangles at page load must stay well under a second. Task 3 measures it on the real set.

---

### Task 1: Face edges (pure geometry)

**Files:**
- Create: `lib/obscura/bevel.js`
- Test: `tests/obscuraBevel.test.js`

**Interfaces:**
- Produces: `bevelEdges({ position: Float32Array, normal: Float32Array, index: Uint32Array|null }, { minAngle, maxAngle, slots } = {}) -> { remap: Uint32Array, index: Uint32Array, distance: Float32Array, bend: Float32Array }`.
  - `remap[i]` is the source vertex of new vertex `i`.
  - `distance` and `bend` hold 4 per new vertex. An unused slot is `FAR` (1000) and bend 0.
  - Bends are in radians.
- Produces: the constant `FAR = 1000`.
- Defaults: `minAngle` 20°, `maxAngle` 150°, slots 4.

- [ ] **Step 1: Write the failing tests** in `tests/obscuraBevel.test.js`:
  - `split cube: every corner sits on two of its face's edges`. A unit cube with 24 vertices (split normals, 12 triangles):
    - Every vertex has 4 used slots.
    - Exactly two of them are 0, and the other two are 1 (±1e-6).
    - Every used bend is π/2 (±1e-6).
  - `face centre is half way to every edge`. The mean of one face's four vertices' distances is 0.5 in each slot.
  - `open quad gets no bevel`. Two coplanar triangles with no neighbours: all distances FAR, and remap is the identity.
  - `smooth cube gets no bevel`. An 8-vertex cube whose faces share vertices by index: all FAR, remap the identity.
  - `concave fold gets no bevel`. Two quads with split vertices meeting at 90° as a valley (the second face's far vertex is in front of the first's plane): all FAR.
  - `degenerate triangles are ignored`. A split cube plus one zero-area triangle: no NaN anywhere, and the cube's slots are as in the first test.
  - `a corner shared by three bevelled faces is split`. Take a split cube and merge one corner's three vertices into one index. No edge is shared by index, because each edge's other end stays split. The result:
    - remap has 26 entries (24 + 2);
    - the three copies map to the merged vertex;
    - every vertex's slots are as in the first test.
- [ ] **Step 2: Run to see them fail.** Run: `node --test tests/obscuraBevel.test.js`. Expected: FAIL, "Cannot find module '../lib/obscura/bevel'".
- [ ] **Step 3: Implement `bevelEdges` in `lib/obscura/bevel.js`** (CommonJS, like `lib/obscura/skin.js`):
  1. Face normals per triangle; skip triangles with area under 1e-10 m².
  2. Group triangles into faces with a union-find: join two triangles that share an edge by vertex index and whose normals agree within 1°.
  3. Each face's boundary edges are the index edges used once in the face. Find the neighbour across each by welded position (positions rounded to 0.1 mm) in a different face.
  4. Bevel the edge only if:
     - it is not shared by index,
     - it is convex (the neighbour's third vertex lies behind this face's plane), and
     - the angle between the normals is in [minAngle, maxAngle].
  5. Merge collinear sides. Keep a side only if the face's vertices all lie on its inner side (within 1e-5 m). Keep the four longest.
  6. Write `d = dot(p - a, inward)` for each of the face's vertices. Duplicate a vertex only where two faces with sides both claim it.
- [ ] **Step 4: Run the tests.** Run: `node --test tests/obscuraBevel.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add lib/obscura/bevel.js tests/obscuraBevel.test.js && git commit -m "Find each face's sharp edges for bevels"`

### Task 2: Bevels and worn edges in the G-buffer

**Files:**
- Create: `lib/obscura/shaders/bevel.js` (the WGSL `BEVEL` chunk)
- Modify:
  - `lib/obscura/bevel.js` (adds `halfFloat`, `bevelledNormal`)
  - `lib/obscura/resources.js` (extract and export `packVertices`; stride 48; material surface)
  - `lib/obscura/shaders/common.js` (Material gains `surface: vec4f`; `MATERIAL_BYTES` 176; VertexIn gains locations 6 and 7)
  - `lib/obscura/shaders/gbuffer.js` (bevel the normal; chip worn paint)
- Test: `tests/obscuraBevel.test.js`

**Interfaces:**
- Consumes: Task 1's `FAR`.
- Produces:
  - Geometry attributes `bevel` (itemSize 4, metres) and `bend` (itemSize 4, radians), read by `packVertices`.
  - Material `userData.bevel` (fillet radius in metres) and `userData.wear` (0–1), read into `Material.surface.xy`.
- Produces: `halfFloat(x) -> number`, the bits of an IEEE half.
- Produces: `bevelledNormal(n, outward, d, theta, radius, footprint) -> [x, y, z]`, the JS reference of the WGSL.
  - The fillet's width is `w = radius * tan(theta / 2)`.
  - It is widened to `we = max(w, footprint)`.
  - The normal turns toward `outward` by `(theta / 2) * (1 - d / we) * (w / we)` where `d < we`.
- Vertex layout:
  - location 6 is `float16x4` at offset 36 (distances).
  - location 7 is `unorm8x4` at offset 44 (bend / π).
  - The stride is 48.

- [ ] **Step 1: Write the failing tests:**
  - `halfFloat round-trips`: 0, 1, 0.0042 and 1000 within a relative 2^-11.
  - `packVertices lays out bevels at 36 and bends at 44`:
    - A 3-vertex geometry with `bevel` and `bend` reads back from byte 36 as halves and from byte 44 as bytes of bend/π.
    - Without them: halves of FAR and bytes 0.
    - The stride is 48.
  - `bevelledNormal`. With n = +y and outward = +x at θ = π/2:
    - at d = 0 it is 45° from n;
    - at d = w it is n;
    - with a footprint 10× w, at d = 0 it is (45°/10) from n.
  - `Material struct ends with surface and is 176 bytes`: `MATERIAL_BYTES === 176`, and `MESH_STRUCTS` contains `surface: vec4f` after `flags: vec4u`.
  - `G-buffer bevels and wears`:
    - The gbuffer code contains `@location(6) bevel` and `bevelNormal(`.
    - The gbuffer code reads `m.surface.x` and `m.surface.y`.
    - `VERTEX_LAYOUT.arrayStride === 48`.
- [ ] **Step 2: Run to see them fail.** Run: `node --test tests/obscuraBevel.test.js`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - In `resources.js`:
    - Move the vertex loop into `export function packVertices(attributes, count)`.
    - Write floats 40 and 41 from `userData.bevel ?? 0` and `userData.wear ?? 0`.
  - In WGSL `bevelNormal(n, world, dist, bend, radius, footprint) -> vec4f` (xyz the normal, w the nearest bevelled edge's distance):
    - Take each slot's in-plane gradient from `dpdx`/`dpdy` of `world` and `dist`, by the cotangent method `perturb` uses. Do this in uniform control flow, once for the vec4.
    - outward = -normalize(gradient), guarded against zero length.
    - footprint = `frame.extra.y * distance from the eye`.
  - Wear: where `m.surface.y > 0`, chip the paint near a bevelled edge:
    - `chip = wear * (1 - smoothstep(0.0, 0.03, edge + 0.025 * (noise - 0.5)))`, with 3D value noise of `world * 60`.
    - Where `chip > 0.5`, the albedo becomes primed steel (0.05, 0.045, 0.04) and roughness 0.65.
  - Bevel before `perturb`.
- [ ] **Step 4: Run the tests and the shader suite.** Run: `node --test tests/obscuraBevel.test.js tests/obscuraShaders.test.js tests/obscuraSkin.test.js`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Round sharp edges and wear paint at them in the G-buffer"`

### Task 3: Bevel the ship

**Files:**
- Modify:
  - `lib/obscura/bevel.js` (adds `bevelGeometry`)
  - `lib/titanic/photometry.js` (adds `SURFACES`, `surfaceFor`)
  - `lib/titanic/ship.js` (applies both)
- Test: `tests/obscuraBevel.test.js`, `tests/titanicBoatDeck.test.js`

**Interfaces:**
- Consumes: `bevelEdges`, `FAR`.
- Produces: `bevelGeometry(geometry: BufferGeometry) -> BufferGeometry`. The result is non-shared, every attribute is remapped, and it adds `bevel` and `bend`.
- Produces: `surfaceFor(name) -> { bevel, wear }`.
  - By kind:
    - paint 4 mm, wear 0.12
    - steel 3 mm, wear 0.45
    - wood 6 mm
    - deck 2 mm
    - metal 1.5 mm
    - cloth 8 mm
    - glow 2 mm
    - glass 0
  - Overridden per material: teak 15 mm (a caprail is rounded), varnish 10 mm.

- [ ] **Step 1: Write the failing tests:**
  - `bevelGeometry keeps uvs and adds bevels`: three's `BoxGeometry(1, 1, 1)` keeps its uv count per new vertex and gains `bevel` with zeros on corners.
  - `surfaceFor`:
    - teak gives 0.015 / 0;
    - iron gives 0.003 / 0.45;
    - an unknown name gives the paint values.
- [ ] **Step 2: Run to see them fail.** Run: `node --test tests/obscuraBevel.test.js tests/titanicBoatDeck.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `bevelGeometry` uses `remap` on every attribute.
  - `ship.js` calls it after `projectUvs`, and `physicalMaterial` sets `userData.bevel` and `userData.wear` from `surfaceFor(name)`.
  - Log the time spent bevelling once (`console.info`), for the load-time check.
- [ ] **Step 4: Run the tests, build, and take pictures.**
  - Run: `npm test` (expected: all pass) and `npm run build` (expected: OK).
  - Headless shots of `rail-sea`, `grand-entrance` and the quiet close-up from the same views as `scratchpad/bdc2`.
  - Expected:
    - Rail caps and window frames show a lit edge line toward the lamps.
    - There are no new WebGPU errors.
    - The logged bevel time is under 1000 ms on SwiftShader's host CPU.
- [ ] **Step 5: Commit.** `git commit -m "Bevel the set's edges and wear its painted steel"`

### Task 4: Cabins lit and dark, with rooms behind the glass

**Files:**
- Create:
  - `lib/titanic/cabins.js`
  - `lib/obscura/shaders/interior.js`
- Modify:
  - `lib/titanic/ship.js`
  - `lib/obscura/resources.js` (`surface.z` = interior)
  - `lib/obscura/shaders/gbuffer.js`
  - `lib/obscura/passes/gi.js` (`emissiveOf` × `userData.tracedShare ?? 1`)
- Test: `tests/titanicCabins.test.js`

**Interfaces:**
- Produces: `CABIN = { room: { width: 2.6, height: 2.4, depth: 3.0, sill: 1.0 }, shares: { dark: 0.45, drawn: 0.3, parted: 0.17, open: 0.08 } }`.
- Produces: `windowState(seed: 0..1) -> "dark"|"drawn"|"parted"|"open"`.
- Produces: `paneUvs(geometry) -> { uv: Float32Array, color: Float32Array }`.
  - UVs are metres from each pane's lower-left corner, along its wall and up.
  - Colour = (seed, width/4, height/4, 1) per connected component.
- Produces: `tracedShare(): number`, what the windows give off on average relative to a fully lit curtain.
- Produces: `roomHit(origin, dir, room) -> { face: "back"|"left"|"right"|"floor"|"ceiling", t }`, the JS reference of the WGSL.
- The material is flagged by `userData.interior = true`. The room's lamp scale is `m.emissive` (the cabin's 6 nits and colour).

- [ ] **Step 1: Write the failing tests:**
  - `window states follow their shares`: 10,000 evenly spaced seeds land within ±0.01 of each share.
  - `roomHit`. From the pane centre, looking straight in, it hits `back` at t = 3. Looking 45° down, it hits `floor`.
  - `paneUvs`. Two boxes 3 m apart each get their own seed and UVs from 0 at their own corner.
  - `tracedShare`: the share-weighted mean of each state's level, between 0.3 and 0.6.
  - `interior shader is wired`:
    - the gbuffer code contains `interiorRoom(`;
    - `resources.js` writes `userData.interior` to float 42 (`surface.z`);
    - `gi.js` reads `tracedShare`.
- [ ] **Step 2: Run to see them fail.** Run: `node --test tests/titanicCabins.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The room is lit by a ceiling lamp with inverse-square falloff, normalised so the back wall under the lamp is 1.0 × emissive. It has:
    - panelled white walls (ρ 0.75), with a dado line at 0.9 m and panel lines every 0.6 m;
    - a carpet (ρ 0.12, red);
    - a white ceiling;
    - a bed box along one side wall by the seed;
    - the lamp's globe at about 30× emissive.
  - The curtains hang 8 cm inside the glass:
    - drawn covers the pane;
    - parted leaves the middle third open;
    - open has none;
    - curtain cloth is the curtain map × 0.85 + room × 0.15.
  - Dark: the room at 0.01 and the curtains at 0.005.
- [ ] **Step 4: Run tests, build, pictures.** Expected:
  - The grand-entrance view shows windows varied: some dark, some curtained, a few with rooms in parallax.
  - No WebGPU errors.
  - The metered EV within 0.5 of before.
- [ ] **Step 5: Commit.** `git commit -m "Light the cabins one by one, with rooms behind their windows"`

### Task 5: Backlight compensation for the close-up

**Files:** Modify: `lib/titanic/photometry.js`, `lib/titanic/game.js`. Test: `tests/titanicBoatDeck.test.js`.

**Interfaces:** Produces: `EXPOSURE.backlight = 1.5` (stops) and `heldEv100(metered, highlight, { backlit } = {})`. The backlit form is the normal EV minus 1.5, without highlight protection, inside the min/max.

- [ ] **Step 1: Failing test:** `backlit close-ups open up`. `heldEv100(1, 50, { backlit: true })` is `heldEv100(1, null) - 1.5`, clamped to `EXPOSURE.min`.
- [ ] **Step 2: Run to see it fail.** Run: `node --test tests/titanicBoatDeck.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `game.js`, the bridge's exposure passes `{ backlit: story.phase === "quiet" }`.
- [ ] **Step 4: Run tests and the quiet shot.** Expected: the face crop's mean is at least 1.6× before, and the wall crop's mean stays under 0.92.
- [ ] **Step 5: Commit.** `git commit -m "Open up for John's face in the backlit close-up"`

### Task 6: Evidence and publish

- [ ] Run `npm test`, `npm run build`, and the CI browser check (`scripts/boatDeckBrowserChecks.js`). Expected: all pass, with a GPU timings line for desktop and phone.
- [ ] Make before/after pictures from the same views:
  - `docs/screenshots/boat-deck/set-before-after.jpg`
  - `docs/screenshots/boat-deck/cabins.jpg`
- [ ] Update the PR description; push.
