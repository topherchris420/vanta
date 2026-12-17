# Ultra: a WebGPU engine with live global illumination for the studio

Status: Approved (approach A, "a new graphics tier", chosen 2026-12-17)

Date: 2026-12-17

## Intent

Make walking the studio in first person look as close to a photograph as a browser can
manage. The picture comes from a rendering engine written for this project, high dynamic
range end to end, with bounced light computed live by our own code from the physics of
light, not baked in Blender and Godot.

The studio is a portfolio about building instruments from first principles. The engine is
meant to be one of those instruments: its light is computed, not borrowed, and it shows.

## Goals

- A new top graphics tier, **Ultra**, rendered by our own WebGPU engine (working name
  **Obscura**, `lib/obscura/`). The same rooms, objects, instruments, tour, map, computer
  and archive keep working on it.
- Light in physical units: illuminance in lux, luminance in nits, lamps in candela, a
  camera exposed in EV100.
- **Live global illumination** with no offline bake. Turning a lamp on or off, or day
  turning to night, changes the bounced light as it should.
- Real soft shadows, reflections traced through the studio, light shafts through dust,
  temporal anti-aliasing, a camera-like auto-exposure, a lens-like bloom and HDR output on
  HDR displays.
- First person becomes the default walking view on every tier. On Ultra, Chrisw still casts
  his shadow.

## Non-goals

- Replacing three.js as the scene description. Rooms, furniture, Chrisw, the instruments
  and picking stay three.js objects built by today's code. Obscura reads that scene graph and
  draws it; it does not use three.js to render.
- Phones. Ultra is a desktop tier. Phones keep Light.
- Per-pixel path tracing. Too slow for a browser at a walking frame rate on ordinary GPUs.
- A time-of-day slider in this round. The engine makes one possible (nothing in it assumes
  where the sun is), but the photographed lakeshore through the windows is fixed at one hour.
  A slider needs a sky that changes with it, which is a separate piece of work.
- Rebuilding the offline bakes. The lower tiers keep using them unchanged.

## Anti-goals (failure even if it technically works)

- Any lower tier gets slower to load or worse to look at. Obscura is loaded only when
  Ultra is chosen (a dynamic import), so other visitors don't download it.
- An interaction that works on High but not on Ultra.
- A WebGPU failure that leaves a blank or frozen room. Every failure drops to High.
- Fake light standing in for computed light on Ultra: the hand-tuned window sheen on the oak,
  the rim light on Chrisw, the painted sun shafts and contact shadows are switched off there,
  because the engine computes what they imitate.

## Constraints

- WebGPU with WGSL. It ships in current Chrome, Edge and Safari, and in Firefox on some
  platforms. Without it, the Graphics menu doesn't offer Ultra.
- Real frame rates can't be measured in the build container: its WebGPU runs on a software
  GPU (SwiftShader) at a few frames a second at best. Correctness is checked there; speed has
  to be judged on real GPUs. The engine therefore exposes GPU timings per pass (timestamp
  queries where available) and has budgets that scale with resolution and probe count.
- The studio is 20 × 18 × 4 m (x −10…10, z −9…9). Static geometry is already merged into one
  mesh per material (`userData.studioStatic`).
- About 20 analytic lights: a sun, a hemisphere fill, 4 spot lights, 9 point lights and a
  spot light per pendant. Many emissive surfaces (LED strips, bulbs, the softbox face, screens).
- Next.js pages router with a static export. Engine code is plain ES modules; pure maths in
  CommonJS where node tests need it, following `lib/studio/`.

## Approaches considered

**How the engine fits the studio** (chosen by Christopher):

- **A. A new top graphics tier inside the studio.** Chosen. Same rooms and interactions;
  WebGPU visitors can choose Ultra, others keep today's tiers.
- B. A separate first-person walk of the same rooms. Faster to push, but a second studio to
  keep in step.
- C. Replace the renderer outright. Visitors without WebGPU would get only the text index.

**How the global illumination is computed** (builder's call, recorded here):

- **Irradiance probes traced against a BVH (DDGI-style).** Chosen. A grid of probes fills
  the studio. Each frame a share of them shoots rays through a bounding volume hierarchy of
  the static scene, shades what each ray hits (direct light plus the probes' own previous
  light, which gives every further bounce over time) and blends the result into small
  octahedral maps of irradiance and of distance. A per-probe distance distribution
  (Chebyshev test) keeps light from leaking through walls. Cost depends on the probe count,
  not the screen size, and it responds to any light change.
- Voxel cone tracing. Memory-hungry at a useful resolution, and the studio's thin interior
  walls leak.
- Screen-space GI alone. Misses everything off screen, including the windows behind you.
- Per-pixel path tracing with a denoiser. The most correct, but far beyond a browser's
  frame budget at this scene size.

**How unported custom shaders are drawn** (builder's call):

- **A foreign layer.** Chosen. Anything Obscura can't translate natively (the Event Horizon
  Archive above all: points, lines and lensing shaders) is drawn by the existing three.js
  WebGL renderer into an offscreen canvas with its own depth, copied into WebGPU each frame,
  and composited with a per-pixel depth test against Obscura's depth. Everything works from
  the first day; porting a shader later is an improvement, not a blocker.
- Port every custom shader before launch. About 20 shader materials, the archive alone large.
- Leave unported objects out of Ultra. Breaks interactions: an anti-goal.

## Design

### Shape

```
lib/obscura/            the engine: knows nothing about the studio
  device.js             adapter, device, canvas, HDR display configuration, loss
  scene.js              reads a three.js scene graph: meshes, skinning, materials, textures, lights
  gpu/                  buffers, textures, pipelines, bind groups, timestamp queries
  passes/               shadow, gbuffer, lighting, gi, reflections, volumetrics, taa, exposure, bloom, output, foreign
  shaders/              WGSL modules, assembled into pipelines
  bvh.js                CPU binned-SAH BVH over static triangles (pure, node-tested)
  probes.js             probe grid, octahedral maps, ray directions (pure, node-tested)
  units.js              photometry, EV100, sky luminance calibration (pure, node-tested)
  camera.js             jitter, reprojection matrices (pure, node-tested)
lib/studio/scene/ultra.js   the bridge: studio specifics (which lights, units, what is foreign)
```

Pure maths is CommonJS and tested in node like the rest of `lib/studio/`. GPU code is ES
modules, loaded only through `import()` when Ultra starts.

### Frame

All targets are `rgba16float` unless noted. Every opaque and alpha-tested pixel is shaded
once (deferred), so twenty lights cost one pass.

1. **Scene sync.** Walk the three.js graph: update world matrices and bone matrices, upload
   any changed geometry, material or texture (three.js `version` counters), cull to the frustum.
2. **Sun shadow.** One shadow map (4096 × 2048, depth32float) fitted to the studio as the sun
   sees it, of everything that casts, Chrisw included even when he is hidden from the camera.
   The sun is 8.44° up and the room enclosed, so the whole studio fits in a narrow band and
   one map gives under a centimetre a texel; the same map serves the GI rays, where cascades
   around the camera would not. It is redrawn only when the sun or a casting moving object
   changes. Filtering is percentage-closer soft shadows with the sun's real angular radius
   (0.27°), so a shadow is sharp at the foot of a chair leg and soft at the top of a wall.
3. **G-buffer.** Depth; base colour; octahedral normal with roughness and metalness; emissive
   radiance; motion vectors; a material id for sheen and clearcoat. Normal maps, alpha test,
   GPU skinning and the TAA jitter happen here.
4. **Direct light.** The sun through its shadow maps. Every local light evaluated analytically
   (GGX specular and Lambert diffuse, with sphere-light energy normalisation for its real
   size). Local-light shadows are traced: one ray per pixel toward one light chosen in
   proportion to its unshadowed contribution, used as a ratio estimator of visibility
   (Heitz et al. 2018), so the analytic shading stays noise-free and only the shadow is
   denoised. Rays hit the static BVH and a set of capsules that follow Chrisw's bones.
5. **Global illumination.** Probe update (below), then each pixel samples the eight
   surrounding probes with trilinear, back-face and Chebyshev visibility weights, biased along
   its normal and toward the eye. Small-scale occlusion the probes are too coarse for comes
   from a screen-space ambient occlusion term applied to indirect light only.
6. **Reflections.** Below roughness 0.55, half-resolution reflection rays are sampled from the
   GGX distribution of visible normals and traced through the BVH. Hits are shaded the same way
   probe rays are; misses see the sky. Then temporal accumulation and a roughness-aware spatial
   filter, and a split-sum DFG term. Rougher surfaces take their specular from the probes.
7. **Transparent surfaces.** Window glass, cover glass and vitrines are drawn forward after
   the opaque lighting, with Fresnel reflection from the traced reflection buffer or probes.
8. **Volumetrics.** Half-resolution ray march along each view ray through a thin uniform haze,
   in-scattering sun light through the sun shadow map with a Henyey–Greenstein phase. That gives
   the shafts through the north windows. The dust motes become lit particles.
9. **Foreign layer.** Composite the WebGL-drawn layer with a depth test.
10. **Temporal anti-aliasing.** Halton(2,3) jitter, reprojection by motion vectors, a
    YCoCg neighbourhood clamp, Catmull–Rom history sampling.
11. **Exposure.** A 256-bin log-luminance histogram (compute), centre-weighted like today's
    meter. Its mean, minus the darkest and brightest few per cent, sets EV100 with adaptation
    (faster brightening than darkening, as today).
12. **Bloom.** Energy-conserving: a dual-filter down/up chain mixed in at a few per cent, no
    threshold. That is how a real lens scatters light.
13. **Output.** Exposure, Khronos PBR Neutral tone curve (the studio's existing choice),
    vignette and dithering. On an HDR display (`dynamic-range: high`) the canvas is
    configured `rgba16float` with extended tone mapping, and the curve's shoulder moves up to
    the display's headroom, so daylit windows really are brighter than paper.

### Global illumination in detail

- **BVH.** Built on the CPU from the static merged meshes once their textures are loaded:
  binned SAH (16 bins), at most 4 triangles a leaf, flattened depth-first into 32-byte nodes.
  Triangles are stored as vertex positions plus a packed record: material albedo averaged over
  the triangle's texture footprint (read once from the material's image), emissive radiance,
  and a flag for single- or double-sided. Traversal is a stack-based loop in WGSL with
  ordered child visits.
- **Probes.** About 0.5 m apart across the studio (41 × 9 × 37). Irradiance is 8 × 8
  octahedral texels per probe and distance 16 × 16 (mean and mean square), each with a
  one-texel border for hardware filtering. Each frame updates a rotating share of probes,
  so cost is fixed: 96 rays each, in a spherical Fibonacci set rotated randomly per update.
  Hysteresis about 0.97, lowered when the light changes a lot.
- **Relocation and classification.** Probes that land inside walls or furniture move up to
  0.45 of the spacing toward open space; probes whose rays mostly hit back faces switch off,
  so a probe buried in a wall can't darken or leak into a room.
- **What a ray sees.** At a hit, albedo × (sun through a studio-wide sun shadow map + one
  traced local light + the probe volume at that point) + emissive. A miss looks up the sky:
  the panorama, scaled to physical luminance.
- **Night and lamps.** Night is the sun's place taken by the moon and the panorama's
  radiance dropping; the lamp switch changes light intensities. The probes follow within a
  second or two. No crossfade between bakes.

### Units

- Sun: illuminance from its elevation through a clear atmosphere (Kasten–Young air mass,
  Linke turbidity about 3), about 30–40 klx at 8.44°, coloured by the same transmittance.
- Sky: the lakeshore panorama linearised and scaled so its upper hemisphere gives the
  horizontal illuminance a clear sky gives at that sun height (about 8–12 klx).
- Moon: about 0.25 lx, bluish by eye. Night sky: a few millinits.
- Lamps: rated lumens to candela (`lm / 4π` for a bare bulb, the beam solid angle for a
  spot). Emissive surfaces in nits matched to their lamp.
- Exposure: EV100, metered. Compensation constants are tuned so the room keeps its look:
  warm sun patches, darker corners, lamps holding pools at night.

These constants live in `lib/obscura/units.js` and the studio's choices in the bridge,
so they are checked in node.

### Integration with the studio

- `quality.js` gains an `ultra` tier at the top of the order, with `engine: "obscura"`.
  `initialTier` never picks it: Ultra is chosen under Graphics (shown only when WebGPU has
  an adapter) or with `?tier=ultra`. Once it has been seen on real GPUs, making it the
  default on capable desktops is a one-line change.
- Choosing Ultra keeps the WebGL room on screen while Obscura starts (adapter, pipelines,
  BVH, first probe pass), then swaps canvases. Startup progress is reported to the page.
- The frame governor treats Ultra like any tier: sustained slow frames step down to High.
  Device loss, a validation error during startup, or a failed adapter request also go to High,
  with the same announcement.
- On Ultra the studio's WebGL post chain, room probes, baked atlases and imitation-light patches
  are not drawn; they stay built so stepping down is instant.
- Chrisw: hidden from the camera in first person but drawn into the sun shadow and the
  capsule set. Third-person view (V) still works on every tier.

### First person by default

`avatarView` starts false, so the walking view is through Chrisw's eyes on every tier, and
the opening shot is unchanged. The Help menu's "Walking view" and the V key still switch to
over the shoulder. The Hall check's camera assertion flips accordingly.

### Testing

- Node (`npm test`): BVH (every ray agrees with brute force over random scenes; SAH cost no
  worse than a median split), probe grid indexing and octahedral round trips, spherical
  Fibonacci coverage, photometric conversions and sun illuminance against reference values,
  Halton jitter, the tier table (Ultra present, never initial, steps down to High), the
  WGSL assembly (every pipeline's entry points and bindings declared).
- Browser (`scripts/studioUltraChecks.js`, Chromium with `--enable-unsafe-webgpu`): Ultra
  starts, renders without WebGPU validation errors, the walk, pick, focus and night switch
  still work, the foreign layer shows the archive, device loss drops to High, screenshots of
  fixed viewpoints by day and night on High and Ultra side by side.
- All existing checks keep passing on the lower tiers.

### Phases

Each phase leaves the studio working and shippable.

1. **Core.** Device, scene sync, G-buffer, sun cascades, analytic local lights, sky,
   exposure and tone curve, foreign layer, tier integration with swap and fallback.
2. **Global illumination.** BVH, triangle albedo, probes with relocation and classification,
   traced local-light shadows, ambient occlusion.
3. **Reflections and glass.**
4. **Camera.** TAA, histogram exposure, bloom, volumetric shafts and lit dust, HDR display output.
5. **First person, documentation, checks and screenshots.**

## Left to the builder

- Exact probe spacing, rays per probe and update share, within the budgets above.
- Whether local-light shadows and reflections share one ray-tracing pass.
- Which custom shaders are ported natively in this round (at least: the sky panorama, the
  resonance panels and the dust) and which stay in the foreign layer (at least: the archive).
- Exposure compensation and bloom strength, tuned against screenshots.
