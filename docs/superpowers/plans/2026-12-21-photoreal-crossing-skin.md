# Skin, Eyes and Heads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The band's faces hold up at arm's length under the deck lamps: heads made from the user's four original faces, skin that scatters light, two-lobe skin specular, wet eyes.

**Architecture:** Heads: each face is outpainted to a whole head (Higgsfield), lifted to a textured mesh (Meshy 7 image-to-3D, about 20 000 triangles, PBR), trimmed at the neck, and at runtime fitted to the rig's head bone while the body's own head triangles are dropped. Skin: a third shading model in Obscura's G-buffer; the lighting pass splits skin's diffuse light into its own target; a separable screen-space pass (Jimenez 2015) blurs it with d'Eon and Luebke's measured six-Gaussian profile and puts it back before TAA. Eyes: a cornea per eye, a small smooth transparent cap on the head, so the lamps catch in it.

**Tech Stack:** WebGPU/WGSL (Obscura), three.js 0.185, Node test runner, Higgsfield (outpaint, Meshy 7).

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md` (goal 3)

## Global Constraints

- Skin is opt-in per material (`material.userData.skin = true`). Every other surface renders exactly as before.
- The skin pass costs nothing when no skin pixel is on screen beyond one dispatch pair.
- Heads ship under `public/titanic/cast/heads/<role>.glb`, at most 3 MB each.
- A head that fails to load leaves the body's own head in place.
- Faces are original faces supplied by the user; nobody is identified or named from them.
- No model identifiers in commits.

## Review Focus

1. A skin pixel next to a far background must not bleed the background into the face (depth and shading-model rejection in the blur). Test in Task 2 (kernel) and checked in the headless close-up.
2. Lighting's "lit" test treats any shading model other than unlit (1) as lit; skin (2) must not fall into the unlit path. Covered by the close-up picture in Task 2.
3. The head fit must follow the head bone through the play and idle clips (attached to the bone, not placed once). Test in Task 3 (`fitHead` is relative to the bone).
4. Triangles shared between neck and collar: only triangles whose three vertices are all head-weighted are dropped, so the collar stays closed. Test in Task 3.
5. Phones: the skin pass runs at the same resolution as lighting; no extra texture beyond two rgba16float targets. Checked by reading the pass's texture list.

---

### Task 1: The measured skin profile as a separable kernel

**Files:**
- Create: `lib/obscura/skin.js`
- Test: `tests/obscuraSkin.test.js`

**Interfaces:**
- Produces: `SKIN_PROFILE` (six `{ variance (mm²), rgb }` from d'Eon and Luebke, GPU Gems 3 ch. 14), `skinKernel(samples = 17, range = 6)` → `Float32Array` of `samples × 4`: offset in mm, then the red, green and blue weights; `SKIN_IOR_F0 = 0.028`; `DUAL_LOBE = { near: 0.75, far: 1.3, mix: 0.15 }`.

- [ ] Tests: the profile's weights sum to 1 per channel; the kernel is symmetric, each channel's weights sum to 1, the centre is its largest sample, red keeps more weight beyond 1 mm than green, and green more than blue. Watch them fail; implement; pass; commit.

### Task 2: Skin in Obscura

**Files:**
- Modify: `lib/obscura/resources.js` (flags.y = 2 for skin), `lib/obscura/shaders/brdf.js` (`shadeSplit`, the two lobes), `lib/obscura/shaders/lighting.js` (lit unless unlit; skin diffuse to its own target), `lib/obscura/index.js` (the pass, between lighting and TAA)
- Create: `lib/obscura/shaders/skin.js`, `lib/obscura/passes/skin.js`
- Test: `tests/obscuraShaders.test.js` (structural, automatic), `tests/obscuraSkin.test.js`

**Interfaces:**
- Consumes: `skinKernel`, `DUAL_LOBE`, `SKIN_IOR_F0` (Task 1).
- Produces: shading model 2 in the G-buffer's emissive alpha; `material.userData.skin`.

- [ ] Test (in `obscuraSkin.test.js`): `materialFlags({ userData: { skin: true } })` gives shading 2, an unlit material 1, others 0 (factor the flag out of `writeMaterials` into an exported helper). Fail, implement, pass.
- [ ] Shaders and pass; `npm test` (structural shader tests) passes; headless close-up of a skin-flagged head raises no WebGPU validation errors; commit.

### Task 3: Heads from the four faces

**Files:**
- Create: `lib/titanic/heads.js`, `public/titanic/cast/heads/*.glb`, `scripts/trimHead.js` (offline: cut a Meshy head at the neck, recentre, write GLB)
- Modify: `lib/titanic/game.js` (load and attach heads after the band)
- Test: `tests/titanicHeads.test.js`

**Interfaces:**
- Produces: `HEADS` (role → face file), `headTriangles(index, joints, weights, headJoints)` → the index without triangles whose three vertices are all mostly weighted to `headJoints`; `fitHead(target, source)` → `{ scale, offset }` that puts the source box's chin-to-crown height and centre onto the target's (both boxes in the head bone's space).

- [ ] Tests: a triangle with one neck vertex is kept; a fully head-weighted one is dropped; `fitHead` matches heights and centres. Fail, implement, pass.
- [ ] Generate John's head first (outpaint, Meshy), trim, view in the headless close-up; then the bandleader's and the bassist's; commit.

### Task 4: Eyes

**Files:**
- Modify: `scripts/trimHead.js` (find each eye on the mesh: the face image's eye centres, cast onto the front of the mesh), `lib/titanic/heads.js` (`corneas(eyes)` → two cap meshes), `lib/titanic/game.js`
- Test: `tests/titanicHeads.test.js`

- [ ] Test: `corneas` places a cap at each eye, facing out of the face, 11.5 mm across with an 8 mm radius of curvature. Fail, implement, pass. Headless close-up shows a lamp's catchlight in each eye; commit; push.

Deferred (not this plan): hair cards; the woman's face (a passenger, staged with the run); a reading pose.
