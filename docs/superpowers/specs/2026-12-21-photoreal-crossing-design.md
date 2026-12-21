# A Name in October on Obscura: the photoreal crossing

Status: Approved ("Make it the game", 2026-12-21)

Date: 2026-12-21

## Intent

Make *A Name in October* the most photorealistic first-person experience a browser can run,
on vanta's own engine, Obscura (`lib/obscura/`): HDR from end to end, with bounced light
computed live from first principles. The game is also an experiment: how far a custom
browser engine can be pushed. Measured progress toward a photograph matters more than
feature count.

## What exists

- **Obscura**, a WebGPU deferred renderer: light in nits and EV100, a BVH of the static
  scene on the GPU, irradiance probes traced each frame (bounced light), traced lamp
  shadows, AO, traced reflections, volumetric light, TAA, bloom, histogram metering.
  Skinned meshes, sheen and clearcoat. No subsurface scattering.
- **The boat deck walk** (PR #125, now merged into this branch): `/boat-deck`, the Olympic
  set from the Godot game dressed for 11:40 p.m. on 14 April 1912, a sky computed from the
  ship's position, 62 lamps at 16 cd and 2400 K, collisions from the set's own geometry,
  headless Chrome checks in CI.
- **The Godot game** (`games/folio/`, exported to `public/studio/folio/`): title, brief,
  a 112-second run along the port boat deck (steam valve, optional passenger, gate,
  blackout), giving the letter to John Law Hume, the violinist in the purple scarf, the
  letter, the 61-second hymn, the return to the lab and its sixth note, the ship survey.
  The cast are ~10k-triangle, vertex-tinted bodies with 18–21 bones and no face rig.
- Codex's last session (a quiet beat between the letter and the hymn, the violinist's
  reaction shot, skin detail on the heads) never reached GitHub. It is rebuilt here.

## Approaches

- **A. Obscura becomes the game (chosen).** The crossing is ported scene by scene onto
  Obscura. Typing 1912 at the studio computer opens it. The Godot export stays only as the
  fallback where WebGPU is missing. One game to keep, and every engine gain shows up in it.
- B. A separate photoreal walk beside the Godot game. Cheaper, but the story and the
  engine never meet, and the faces, the scene that most needs realism, stay in Godot.
- C. Push Godot instead. Its web export is limited to the Compatibility renderer: no
  live GI, no HDR pipeline worth the name. Rules out the point of the request.

## Goals

1. **A camera, not a renderer, finishes the picture.** White balance by chromatic adaptation
   to the scene's light (carbon-filament lamps are about 2400 K), a film-like tone curve
   that rolls highlights off instead of clipping, metering that protects highlights, and
   low-light behaviour: colour fading toward the scotopic at night, fine luminance grain.
2. **The story, played start to finish in Obscura**, starting with the vertical slice:
   walk the deck to the band, give John the letter, a quiet beat in which he reads it, his
   reaction, then the hymn. Then the rest of the run, the lab and the survey.
3. **Skin and eyes good enough for arm's length under lamplight.** Screen-space subsurface
   scattering with a measured skin profile, two-lobe skin specular, eyes with a refracting
   cornea and a wet highlight, hair as cards. Heads built from the four original faces the
   user supplied, with their photographed lighting removed first.
4. **The set where the camera goes.** Bevelled edges, worn paint over steel, soot, teak,
   brass; all 62 lamps lighting and shadowing; rooms seen through the windows.
5. **Speed.** 60 fps at 1080p on a recent desktop GPU (an RTX 3060 or Apple M2 class) on
   the top tier; phones on a lighter tier.

## Non-goals

- Per-pixel path tracing at walking frame rates.
- New gameplay. The port keeps the Godot game's design, timing and text unless a scene
  change was asked for (the quiet beat and reaction shot were).
- Recreating any film's characters, look or music. The cast, letter and arrangement stay
  original; the ship and the hymn are historical.

## Anti-goals

- A picture that is technically impressive and looks like a game: orange everything,
  blown lamps, plastic skin. Each step is judged by screenshots against what a camera at
  night on that deck would record.
- Losing the Godot game before the Obscura edition reaches its ending.

## Constraints

- Static export (`output: "export"`); the game is a Next.js page plus `lib/` modules.
- This container has no GPU: speed is measured on a software GPU here and must be
  confirmed on real hardware by the user. Pictures from the headless check are the
  primary evidence in this repo.
- Art: Higgsfield (421 credits on Plus at the start) for textures, references and props.
  No Blender in the container.
- Next.js 16.4: read `node_modules/next/dist/docs/` before touching page code.

## Order of work

1. Merge PR #125 into this branch; unstick its CI check (no timeout; ImageMagick missing).
2. Camera (goal 1). Judge by before/after pictures from the same views.
3. The bandstand slice (goal 2) with the existing bodies.
4. Skin, eyes and heads (goal 3).
5. Set and lamps (goal 4), then the rest of the story, then the studio's 1912 code.

## Left to the builder

Shader structure, data layout and the exact tone curve; how heads are produced from the
faces (image-to-3D, projection onto a base head, or both), judged by the picture; how far
each milestone goes in one sitting.
