# The studio

`/studio` is the portfolio as a place you can walk around. It's a 3D studio built from
`data/practice.js`, with one room for each channel, the Event Horizon Archive in an
instrument of its own, and a computer you can sit down at. The home page and `/research`
work independently. The portfolio’s Explore menu also takes you straight to a work.

![Chrisw reading at the desk beneath the five-piece enamel mobile, with a terrace maple beyond the glass.](../public/studio/opening.webp)

Choose **After dark** at the door or inside the studio. The moon rises over the lake,
the hills go dark, and the reading lamps pick out the desk and the bookshelves.
The switch returns you to afternoon light without moving you.

**Enter the Studio** starts in first person. Walk with WASD or the arrow keys. Drag to
look around, or press **L** for free mouse look and **Esc** to release the pointer.
**M** opens the map. **V** or the eye switches to the view over Chrisw’s shoulder.

Choose **Map → Window seat** for a quiet view from the armchair in the Archive.
The camera settles at sitting height and only the light, sound and **Stand up**
controls remain. Press **Esc** or choose **Stand up** to return to the Archive.
Sitting down leaves your sound preference alone.

| Afternoon | After dark |
| --- | --- |
| ![Soft sunlight on the lake below two snow-capped peaks](screenshots/studio/window-seat.webp) | ![The moon and the lights of the far shore reflected in the lake](screenshots/studio/window-seat-night.webp) |

To see indirect light at work, visit the Library and switch on the reading lamp.
Press **G** while walking or use **Help → Diffuse lighting** to switch between **Global illumination** and
**Direct only** while looking at the nearby wall. Reflections stay on in both modes.
For a second comparison, return to the Hall and press **3**. The monitor casts the
note’s colour onto the desk. [How the lighting works](#light-transport)

![Chrisw in front of the Archive with five wave traces to the left and a rosette to the right.](screenshots/studio/after-dark-archive.webp)

## Light on the terrace

Choose **Map → Window seat** for the lake. Stand up and look down through
the glass to see a pair of tire tracks in the grit. The tread has pressed
the grains down and pushed a small ridge up along each edge. Walk back
toward the desk and turn to face the glass. On desktop **High**, the
window frames and furniture move in the reflection on the oak.

![Two lines of tread cross the terrace grit in the afternoon light.](screenshots/studio/north-terrace.webp)

Use **Help → Graphics** to change quality. The studio keeps the image
sharp when you stand still, take a photograph or use reduced motion.

## The Gallery

Walk through the east doorway or choose **Map → The Gallery**. Choose a sculpture,
then drag sideways to turn it or up and down to change its shape. The two sliders
do the same thing with the arrow keys. Each object keeps its settings during the
visit. **Reset shape** restores the starting pose. You can move between a sculpture
and the original artwork from either panel.

![Four sculptures and the original works in the Gallery](screenshots/studio/gallery-sculptures.webp)

The portrait carries the paint around 36 solid sections. Six red layers move
across the face. Green Machine fans the cover into nine curved blades. Seven
copper and brass rings take their arrangement from the 432 Hz still. These are
new interpretations made for Vanta. The paintings and the original exhibition
links remain on the walls.

Open the folded print, or choose **Index → Play the experiment cabinet**.
The same cabinet is available in the studio computer’s Experiments app.
Choose a study to change the physical model. **Play here** opens the full work
and **Back to sculpture** closes it. The cabinet includes all eight open experiments,
The Returning Note and The Held Note. Autopoiesis has a separate entry for each score.

| Score | Screening |
| --- | --- |
| Borrowed Consonants | What the Eye Owes |
| After You | A Walk for Two Cards |
| The Fifth String | Between Two Ears |

The cabinet uses the original study and film pages, including their playback,
captions and score controls. Only the selected page loads, after a visitor asks.
The room stops drawing while the study is open. Closing it unloads that page, so
save any work there first. Choose **Open separately** to keep the study open.
The text index also works without the 3D scene.

## Play the Hall

Tap the enamel shapes above the desk, use the five note buttons, or press **1** through
**5**. Each shape plays one room's pitch, from the Recording Studio's G3 to the
Gallery's C5. Try **3** and watch the Workbench's E4 travel across the monitor.
Look past the desk at the two wall displays. The west frame draws the five waves
across the glass. The east frame winds them into a rosette. Each note brightens and
reshapes its trace on both sides. The curve on the oak floor is the same drawing
the Chord Press makes for that note.

![E4 on the hanging mobile, the monitor and the Hall floor.](screenshots/studio/mobile-notes.webp)

The studio opens in silence. Turn on **Sound** to hear each note from its position
above the desk. Reduced motion holds the brass pivots and lake still, switches the
lighting immediately, and keeps the note and its drawing visible.

## The audit

The studio began with a read of the existing site. This is what it found, and what the
studio does with each part.

**Kept as it is**

- `data/practice.js` is still the only source of content. The studio reads works, statuses,
  receipts, threads, the epigraph and `now` from it, and never restates them.
- The portfolio and research atlas remain accessible without loading studio code.
  The studio link on the home page uses a still from the 3D room.
- The sound contract. Every visit starts silent, nothing creates an `AudioContext` until
  the visitor asks for sound, chords are voiced and capped by `createChordVoicing` and
  `createStrum`, and the Green Machine excerpt never preloads or autoplays.
- The runtime contract: the pixel ratio is capped at 1.5 on High and Balanced and 1 on Light,
  hidden tabs pause, reduced motion gets a still scene, and a WebGL failure falls back to
  text.
- The static export. Nothing new needs a server. `getStaticProps` reads the catalog and
  `docs/MATH_RESEARCH.md` at build time.
- The visual system: ink, surface, paper, mint and amber, Syne and Space Grotesk, mono
  metadata, hard edges and ruled lists.

**Extended**

- `lib/eventHorizonArchive.js` takes an `embedded` option. The studio mounts the same
  archive the home page uses, with the same shaders and detail tiers, inside its own scene.
  It passes the visitor's camera in, and every ray of light is bent on its way to that eye,
  so the arch and the ring change as you walk round it. The disk is tipped towards the door,
  because it hangs at eye height, where a level one would be a line. On Ultra the archive
  comes through the foreign layer, which only adds light: the shadow is solid there, and the
  gas does not dim what is behind it.
- The research atlas runs inside the computer's Atlas window, served from `/research`
  itself. Search, the connection map, stated and inferred links, URL state and the reading
  list are the real ones.

**New**

- `lib/studio/` holds the pure logic, all of it tested in node: the floor plan, walking and
  routes, graphics tiers, instruments, the library, the terminal and the page content.
- `lib/studio/scene/` holds the three.js scene.
- `components/studio/`, `hooks/useStudioAudio.js`, `hooks/useRecording.js` and
  `styles/Studio.module.css` are the interface.
- `scripts/studioBrowserChecks.js` runs the browser checks.

## How it fits together

| Area | Entry point |
| --- | --- |
| Floor plan, rooms, objects, discoveries, tour | `lib/studio/layout.js` |
| Walking, collision, routes, camera poses | `lib/studio/navigation.js` |
| Graphics tiers, frame governor, render policy | `lib/studio/quality.js` |
| Scope, plate, keyboard and tuning-game maths | `lib/studio/instruments.js` |
| The Library's volumes, markdown reader | `lib/studio/library.js` |
| Sandboxed terminal and its file tree | `lib/studio/terminal.js` |
| Everything the page shows, assembled | `lib/studio/content.js` |
| Renderer, lights, camera, picking, frame loop | `lib/studio/scene/index.js` |
| Walls, windows, sky, lake and light shafts | `lib/studio/scene/architecture.js`, `lib/studio/scene/lakeside.js` |
| Triangle tracing and light transport bake | `scripts/studioTracer.cjs`, `scripts/bakeStudioTransport.cjs` |
| Probe grid and live relighting | `lib/studio/transport.js`, `lib/studio/scene/daylightVolume.js` |
| Lightmaps and reflections | `lib/studio/scene/surfaceLight.js`, `lib/studio/scene/roomProbes.js`, `lib/studio/scene/planar.js` |
| Terrace and light scattering | `lib/studio/scene/terrace.js`, `lib/studio/scene/subsurface.js` |
| HDR camera and lens | `lib/studio/exposure.js`, `lib/studio/scene/post.js`, `lib/studio/scene/lensScatter.js` |
| What is in each room | `lib/studio/scene/rooms.js` |
| Turned, bevelled and upholstered furniture | `lib/studio/scene/furniture.js` |
| Page state, panels, sound, tour | `pages/studio.js` |
| Desktop and its apps | `components/studio/Desktop.js`, `components/studio/apps/` |
| Object panels | `components/studio/panels/` |
| Text index (SSR, and the whole studio without WebGL) | `components/studio/StudioIndex.js` |

The page makes every decision: what's open, what's playing, what has been found. The scene
only draws and moves the camera. It exposes a small imperative API (`focus`, `release`,
`goto`, `setScope`, `setChord` and so on), never touches the DOM outside its host element,
and never plays sound.

`buildStudioLayout` refuses a practice model it can't house. A build fails if a work has no
object in its own room, a thread is hidden in a room it doesn't span, or a painting is hung
that the Art channel doesn't have. Add a work to `data/practice.js` without giving it a
place, and `npm test` says so.

## The rooms

| Room | Channel | What you can do |
| --- | --- | --- |
| The Library | Writing, C4 | Read Life of a Line (title page and a pointer to the paperback), the location papers, the research notebook (`docs/MATH_RESEARCH.md`), Resonant Intelligence, and every preprint the atlas credits to Christopher. Switch on the lamp. Open the collector’s cabinet for a symbolic folio, the dated Courtyard Pokémon collection catalogue and a link to the original images on Courtyard, without any wallet integration. Values are historical estimates, not offers; no third-party images are embedded. |
| The Workbench | Instruments, E4 | Drive the signal generator and watch the oscilloscope, in time or X–Y mode. Drive the resonance plate and watch the sand find its nodal lines. Strike the tuning fork. Read CIRCLE's polygraph, DRR’s comparison of lagged and whitened correlation and the R.A.I.N. Lab card. |
| The Simulation Room | Worlds, G4 | Inspect the Pine Gap, Lop Nur and Mannahatta dioramas and launch the live sites. Look at the one real Pine Gap frame, labelled as a still. Pick up the person's controller. |
| The Gallery | Art, C5 | Look closely at the three works in the Art channel, under track lights, with their captions and associated works. Read the Rooms, Cymatics and Signal Lab cards. |
| The Recording Studio | Music, G3 | Play the two-octave synthesizer, with its five channel keys marked. Put on Green Machine. Patch the loose cable. |
| The Hall | rest | Play the hanging mobile. Sit at the computer. Take home a print from the Chord Press. Read the Now card. |
| Event Horizon Archive | rest | Change its index model, then cross into the atlas. |

Each room's pendant lamp hangs one wavelength of the room's note below the ceiling
(343 m/s ÷ frequency), so G3 hangs lowest. Each chime is cut to length as one over the
square root of its frequency.

### The Chord Press

Choose **Play the Chord Press** on the opening screen with a click, Enter or Space.
The three entry buttons become available when their handlers are attached.
If the controls never finish loading, **Reload the studio** works without JavaScript.

While the 3D room loads, the press shows a paper preview. You can change notes,
save or reopen an edition, or choose **Use text studio** to keep working without
the room. If 3D fails, the same controls and selection stay in place. **Reload to
try 3D** starts a fresh visit, so save any chord you want to keep first.
Escape closes the press. While the room is pending, it returns to the opening
choices. Escape also cancels a pending **Enter the Studio** request.

In the Hall, face the five chimes on the walnut wall or choose **Play the Chord Press** from the Index. Each room contributes a note and a different ink. Switch notes in or out to watch the brass pen trace the new figure. **Pull a print** plays the selection again. **Save print (PNG)** gives you the same design at 1600 × 2000 pixels, with the notes and edition printed in the margins.

Every print is also an edition, in three files that come from the same chord:

- **Save print (PNG)**, the sheet as above.
- **Save sound (WAV)**, the chord as the press strums it: the studio's own `createStrum` voicing, rendered sample for sample by `lib/studio/chordEdition.js` (sines rolled 45 ms apart from the lowest note, a linear attack to the capped chord level, a half-second hold, an exponential ring). It is 44.1 kHz, 16-bit, mono and dry, because the room's spatial panning depends on where a listener stands. The panel describes the file in words beside the button.
- **Save edition**, a small `.edition.json` record of the notes, frequencies and strum settings.

The record is also written into the PNG (a `tEXt` chunk named `Vanta Edition`) and the WAV (its `LIST/INFO` comment), so **Reopen an edition** accepts any of the three. Reopening presses the chord again: the pen redraws it, and it sounds only if sound is already on. An edition made before a retuning opens with today's notes, and says so. Files are made and read in the browser. Nothing is uploaded, and an edition holds no date, device or visitor details, so the same chord always makes the same bytes. `tests/studioChordEdition.test.js` checks the strum against `hooks/useStudioAudio.js`.

![Five tuned chimes beside the framed plotter and its finished five-voice print in the Hall.](screenshots/studio/chord-press.webp)

The pen works with sound off. Reduced motion shows the finished sheet immediately. The text studio also displays the print and offers the same downloads and reopening.

## Musical structure

- When sound is on, walking into a room sounds its note once, from its pendant (spatially
  placed), and that pendant brightens.
- The five chimes sound the coda. All five pendants light, the HUD reads `∿ One chord`, and
  the chord's name comes from `nameChord`, as on the home page.
- Each thread is hidden in a room it spans. Finding it sounds its chord and lights its
  rooms:
  - Provenance: the reading lamp.
  - Resonance: the tuning fork.
  - Agency: the second controller. Its coda, "Two notes. The third is held by a person.",
    becomes a button that holds C4 under E4 and G4, which completes the triad.
  - Translation: a patch cable. Plugging it in makes the synthesizer drive the plate.
- **Resolve**, in the computer's Experiments app, is the playable game. The five strings
  arrive out of tune, and each strobe drifts until its string is right. With sound on,
  Listen plays the string against its true pitch so you can tune by the beating. When all
  five are in, the chord resolves.
- What the room shows (speaker cones, VU meters, the rack scope, pendant levels) is
  computed from what is being played: the synth's envelope, and the recording's stored
  loudness curve. It never comes from the audio output, so the room reacts the same with
  sound off.

## Getting around

- **Walk** with WASD or the arrow keys. Hold Shift to hurry. On a phone, use the
  thumb pad. Drag the scene to turn or tilt the camera.
- **Press L** while walking to capture the mouse. The controls disappear, leaving
  a small centre dot. Aim and click, or press E when the object’s prompt appears.
  Esc, L or Tab releases the mouse. Opening a panel or map also releases it.
  If the browser blocks pointer lock, drag to look as usual.
- **Click or tap** an object to approach it. Its prompt also works as a button.
  Press Esc or use **Back to the studio** to return to walking.
- **M** opens the map. Choose a room on the floor plan or in the list. **Index**
  lists the rooms and objects as text and works without WebGL.
- **V**, the eye button and **Help → Walking view** switch between first person
  and the shoulder camera. On narrow screens you arrive one step further back
  so all five hanging shapes fit in view.

The walker integrates acceleration and braking over each step, slides along walls
and raises the camera slightly with each footfall. Reduced motion keeps the eye
height steady and cuts directly to destinations. Automatic routes use A* on a
quarter-metre grid, then remove unnecessary turns. When an object panel opens,
the camera’s optical centre shifts to the part of the room still visible.

## Honesty rules the studio keeps

- **No invented writing.** The Life of a Line volume holds its title page and says the
  poems are in the paperback. Preprint pages are the catalog's own records and say they
  are not peer reviewed.
- **Artwork and scenery.** The works on display come from `public/work/`. Photographic
  building materials and the landscape are credited below. Labels and instrument displays
  are drawn in the browser.
- **Simulations are labelled.** The scope and the plate say they are models, computed from
  their controls. The Pine Gap projection is labelled *Still frame, not a live feed*. The
  dioramas say they were made for the room, and so do the three plan drawings on the
  Simulation Room's monitors (*Drawn for the room · not a live feed*). The Workbench's
  mode table is computed from the same equation that drives the plate, and says so.
- **Furniture is furniture.** Chairs, a sofa, rugs, plants, lamps, acoustic panels, a
  diffuser, headphones and an audio interface make the place lived in. None of it is
  presented as Christopher's work or as a claim about him.
- **Live means Live.** The Experiments launcher only offers works whose status includes
  Live, through their own evidence links. CIRCLE, a prototype, isn't offered.
- **The terminal is a sandbox.** It's a fixed command table over a virtual tree built from
  the practice model. `..` above the root goes nowhere, and there is no eval, network or
  real file system. The only effects it can ask for are a closed list: open a window, walk
  to a room, sound the chord, leave.

## Look

The studio is a creative loft in the last hour of afternoon light.

![The Hall in first person on High, from beside the desk.](screenshots/studio/studio-hall.webp)

| Afternoon in the Library | After dark |
| --- | --- |
| ![Afternoon light through the Library windows](screenshots/studio/studio-library.webp) | ![The same room lit by the pendant, table lamp and reading lamp](screenshots/studio/studio-library-night.webp) |

![The Hall, Recording Studio and Gallery in the walkable studio.](screenshots/studio/studio-details.jpg)

- In the Recording Studio, the 25-note keyboard has full-size keys, a sloped instrument
  panel and four working knobs. The monitor cones travel along their voice coils. The
  turntable cues its stylus into the lead-in, tracks inward at 33⅓ rpm and lifts before
  returning to its rest. Platter phase follows the recording's playhead. On a narrow screen the camera
  pulls back to keep the deck and sleeve together, or to show both ends of the keyboard.
- The gallery's track heads aim at the displayed works. A floating frame leaves a shadow
  gap around the impasto portrait. A shallow bump map derived from the painting photograph
  approximates brush relief. The two paper mounts have bevelled openings and mitred wood
  frames.
- A laminated walnut chair curves from seat to back at the Hall desk. The softbox grid
  limits how much of its diffuser is visible from the side. Each patterned rug uses a
  different museum photograph and a separate weave map.
- **Surfaces.** Oak planks, walnut veneer and plaster use photographic colour and surface
  detail at a fixed scale in metres. Separate roughness maps control the finish on wood.
  The walnut grain follows long rails and vertical stiles. Woven seats and the pleated
  linen at the window have a fine normal map and a soft grazing highlight.
- **Tire impressions.** A seeded grain field and staggered tread generate colour,
  normal, roughness and ambient occlusion maps for the north terrace. The
  normals follow a height field with up to 8 mm of compression. This is a
  surface effect. The terrace geometry and walking boundaries stay fixed.
- **Subsurface scattering.** WebGL approximates transmission through thin
  leaves and lets red diffuse farther around the shadow edge on skin.
  Each light contributes after shadowing. Eye sockets, curls and surface
  highlights keep their detail. Ultra uses its own screen-space diffusion
  on the shared head and hand material, which also includes the curls.
- **Windows.** The afternoon sun sits 8.44° above the horizon.
  A local 128 × 32 half-float HDR image provides the clear sky from the
  horizon to the zenith. It uses the same atmosphere as Ultra. The 4K strip
  adds cloud and terrain detail and stands in if the HDR image fails to load.
  The shader adds a bright 0.53° solar disc in the direction that sets the
  shadows. Below the horizon the view ray meets a lake plane. Three scales of
  ripples steer the reflection, and a Fresnel term makes the water more
  reflective at grazing angles. Reduced motion holds the waves, curtains and leaves still.
  The north window glass uses the room probe for reflections so the archive's
  point light doesn't cast an isolated green spot across the distant mountains.
- **Light sources.** The sun, long and gold, laying the window grids across the floor and
  up the archive bay's east wall; recessed downlights, the ones near a wall throwing a
  scallop down the plaster; a spun charcoal-and-brass dome pendant in each room; a
  softbox key light; a globe floor lamp; a brass desk lamp; a green-glass banker's lamp on
  the Library table; a drum lamp in the Recording Studio; warm LED strips under shelves
  and along the walnut slat walls. Lamps near pale walls sit inside their shades, toward
  the room, so they don't burn hot spots into the plaster.
- **Reflections and wall displays.** The oak normal and roughness maps break
  up the reflected light. On lower tiers the highlight comes from projecting
  the north windows onto the boards.
  The two screens in `resonance.js` read the same ordered pitches and active
  channels as the mobile. Each screen uses one plane and a fragment shader.
- **Materials.** The oak floor carries a satin varnish and the walnut a lacquer, so the
  pendants reflect in the Hall floor at night. Brass, steel and aluminium are fully
  metallic, with a procedural wear map breaking up their gloss. Sofa, linen, curtains
  and rugs have sheen in their own dye colour. Monitors, scopes and the archive's light
  boxes sit behind anti-reflective cover glass that reflects only the room probe. The
  sun's shafts are integrated per pixel through each beam and stop at the first wall
  (`lib/studio/sunShaft.js`). Downlight scallops follow a wall-wash profile
  (`lib/studio/wallWash.js`). Light drops the varnish, lacquer and cover glass.

- **Furniture.** `furniture.js` builds pieces the way they are made: tub chairs whose
  barrel is an extruded, bevelled arc wrapping into the arms; a three-seat sofa with loose
  cushions; bent-back side chairs; a leather gallery bench; turned pedestal tables with
  marble tops; museum vitrines over the dioramas; lathe-turned planters; a quadratic-
  residue diffuser; fabric acoustic panels; jute rugs under the patterned ones. All of it
  is static, so it joins the merged batches and costs no extra draw calls per piece.
- **Interaction.** The use prompt sits on the object it's about, a ring marks anything
  nearby that can be used, and viewfinder corners frame the thing in reach.
  Free mouse look replaces these cues with the centre dot and a bottom prompt.
- **The computer.** Sitting down glides the camera to the desk. On a screen at least
  1100 × 680 the desktop then grows out of the monitor into a bezelled screen with a faint
  glass sheen, and the room stays visible round it, held still and dimmed. On smaller
  screens it fills the view, one window at a time, as before.

## Light transport

The studio uses Three.js for WebGL 2 rendering, physical materials and scene
geometry. Vanta supplies the ray tracer, the light transport model, the material
shaders that apply its results, and the camera’s exposure and lens pipeline.
The expensive ray queries run when the studio is built into lighting assets.
The browser can then change the power and colour of lights as you play.

### Diffuse bounce

The offline tracer builds a bounding volume hierarchy over the exported opaque
triangles. It chooses splits by surface area and tests rays against triangles
with the two-sided Möller–Trumbore algorithm. Each of **6,272 probes** on a
32 × 7 × 28 grid starts 512 rays on a rotated Fibonacci sphere at the default
settings. That gives 3,211,264 primary rays. Each path can scatter up to three
times. At a bounce, the tracer tests visibility to the sun and nearby lamps,
weights their contribution by the surface colour and angle, then samples the
next direction from a cosine-weighted hemisphere.

The tracer keeps nine contributions separate along each path. They cover sky
and sun, fixed fixtures, five room pendants, the Library reading lamp and the
Hall monitor. For each source and colour channel it stores four first-order
spherical harmonic coefficients, one constant and three directional terms,
convolved with the receiving surface’s cosine response. The resulting
`transport.bin` uses 16-bit floats and occupies about 1.29 MiB.

When the lighting changes, the browser weights the source contributions by
their current intensities and the monitor’s RGB colour. It skips small changes
to avoid uploading the volume for every flicker. The shader samples the
resulting 3D texture with trilinear filtering and uses the surface normal to
evaluate the incoming light. A small offset along that normal reduces leakage
through walls.

Furniture and the avatar receive the full directional field. Walls, ceiling,
worktops, floor and rugs already have detailed daylight and lamp lightmaps
baked in Blender Cycles. Those surfaces get a **signed correction** for changes
from the lamp and monitor settings used in the bake. A dimmer lamp can take
light away, and the resting lamp contributes only once. Direct sun and lamp
lighting are evaluated in WebGL. **Direct only** turns off indirect diffuse
light on the studio’s shaded materials while keeping specular reflections,
emissive surfaces and the camera pipeline active.

### Direct shadows

The tracer also estimates the visibility of the local lights from each
lightmap texel. For each of two groups, point lights and spotlights, it
chooses 12 samples in proportion to the irradiance each lamp could deliver.
The samples cover a small spherical diffuser so the edge of a shadow softens
as the distance between object and receiver increases.

Two 1024 × 1024 maps store the resulting fractions in red and green. One
covers the floor and rugs, the other the walls, ceiling and worktops. The
shader applies them to the corresponding groups of lights while evaluating
the materials. The sun and the High tier’s key light use their own shadow
maps. The local light loops skip out-of-range fixtures before evaluating
the physical material.

### Reflections

Each of the seven rooms has a day and a night view captured in WebGL. The
bake prefilters each 128-pixel cube face for different surface roughnesses
and packs the results into `room-reflections.webp`, a lossless WebP with
logarithmically encoded radiance. The shader decodes each lighting state
before blending between them. A reflected ray intersects the room’s bounding
box so a window highlight moves across the floor as you walk. Views blend
across doorways. The browser loads one atlas and can start walking without
rendering fourteen sets of cube faces.

On desktop High, a camera mirrored across the oak also captures the solid
room batches, sky and visible figure in a 256 × 160 HDR texture. The floor
clips the reflected view. Projecting from the saved camera keeps the image
anchored between updates. A stationary view samples the room four times
per second at most during continuous rendering. Turns and walking usually
refresh it up to 12 times per second, with immediate updates for large
movements, photographs and on-demand frames. The portrait skips this pass.
The mobile, Balanced and Light paths keep the cheaper window projection.
Ultra uses its own ray-traced reflections.

### HDR camera

On Balanced and High, the scene renders into a linear RGBA16F target. A
128 × 64 grid measures centre-weighted log luminance on the GPU, then reduces
the result to one texel. Exposure follows a brighter scene faster than a
darker one. Reduced motion makes the adjustment immediate. The meter’s range
is −2.5 to +3 stops. After dark, the target drops by 1.4 stops and the upper
limit becomes +1.5.

**Help → Exposure** adds up to three stops in either direction in quarter-stop
steps, after metering. At +1 EV twice as much light reaches the tone mapper.
**Reset exposure** returns to zero. The adjustment also works with the fixed
day and night exposures on Light.

The lens redistributes 6.8% of the image through a pyramid of increasingly
broad blurs. This lets bright sources glow without a brightness threshold
and preserves a uniform grey field. A gentle cos⁴ falloff follows the lens
axis, including when the view shifts for an open panel. The camera scales
RGB together to hold hue. A soft toe preserves shadow detail, then a smooth
shoulder compresses peaks above 0.36 toward display white. After sRGB
conversion, a small dither limits banding. The canvas uses standard display
range. Light uses Khronos PBR Neutral at a fixed exposure. If floating-point
render targets are unavailable, the renderer also uses this direct path.

The WebGL HDR camera grades shadows slightly cooler and highlights warmer,
with the tint fading near black, white and saturated colours. High also
reprojects the existing occlusion depth to measure camera motion while
walking and gliding. Its 1/120-second shutter spans at most eight pixels,
rejects samples across depth edges and closes on cuts or slow frames.
Independent object motion has no blur. Reduced motion, the hand camera,
the portrait and photographs all bypass this effect.

Earlier comparisons show the [first lighting bake](screenshots/studio/baked-gi.jpg)
and the [first metered camera](screenshots/studio/hdr-gi.jpg).

## Ultra: live light on WebGPU

Ultra is the top graphics tier. It draws the same studio with Obscura (`lib/obscura/`),
a rendering engine written for this project on WebGPU. Its light is in physical units
and stays high dynamic range until the last step. The bounced light is computed while
you walk, not baked. The rooms, instruments, tour, map, computer and archive work as
they do on High.

The homepage uses matched 1600 × 900 stills captured in the studio’s High graphics tier,
with 960 × 540 WebP variants for smaller displays. The live Ultra renderer is unchanged.

| Afternoon | After dark |
| --- | --- |
| ![The Hall in the afternoon, with sunlight crossing the oak floor](../public/studio/window-day.webp) | ![The Hall after dark, lit by its lamps and screens](../public/studio/window-night.webp) |

An earlier comparison shows [High beside the first version of Ultra](screenshots/studio/ultra-comparison.jpg).

- **Choosing it.** The opening screen has a **Turn on Ultra lighting** button, and Graphics under Help offers "Ultra (live light, WebGPU)" only when
  the browser hands out a WebGPU adapter, and `/studio?tier=ultra` asks for it from the
  address. The studio never picks Ultra by itself. The WebGL room stays on screen while
  Obscura starts (pipelines, the ray hierarchy, the first pass over the probes), then
  the canvases swap. A failed start, a lost device or a validation error during startup
  drops the studio to High and announces it. When frames run slow, the frame governor
  first lowers the resolution Ultra draws at (to 85%, 70%, then 60%), and only then
  steps down to High. Obscura is a separate download, fetched only when
  Ultra is chosen.
- **What gives way.** On Ultra the WebGL post chain, the traced transport volume and
  local visibility maps, the baked room reflections and atlases, the hand-tuned window
  sheen, Chrisw's rim light, the painted sun shafts and the contact shadows are not
  drawn, because the engine computes what they imitate. They stay built, so stepping
  down is instant.
- **Units.** Obscura's units are in `lib/obscura/units.js`, and the studio's choices
  are in `lib/studio/scene/ultra.js`:

  | Light | Level |
  | --- | --- |
  | Sun at 8.44° | about 56,000 lux facing it, coloured by the air it crosses |
  | Sky | what the atmosphere scatters: near 600 nits overhead and 10,000 at the horizon beside that sun; 2 to 50 nits in the blue hour |
  | Moon | a crescent of 1,500 nits, which lights nothing by itself |
  | Lamps | three.js intensity × 40 cd (points) or × 60 cd (spots): the desk lamp near 50 cd, the gallery spots near 1,000 cd |
  | Bulbs, shades, the softbox face | 900 nits per unit of their colour |
  | Screens | 180 nits per unit |

  The camera is exposed in EV100. A 256-bin histogram of the picture's luminance,
  weighted toward the centre, is read back each frame. Its mean, with the darkest and
  brightest 4% left out, sets where the eye adapts: three stops a second toward a
  brighter scene, about one toward a darker one. As on the other tiers, the eye adapts
  only partly around a held level, and after dark it is held back further, so night
  stays a night. Ultra keeps 30% of that hold, because its lamps light the room.
- **Outdoors.** Nothing past the glass is a photograph. `lib/obscura/atmosphere.js` works
  out the sky from the sun's height alone: Rayleigh scattering by air, Mie scattering by
  haze and absorption by ozone, with every order of scattering (Hillaire 2020, Bruneton's
  coefficients). It gives the sun's colour and strength too, so the light on the floor
  and the light on the mountains agree. `shaders/outdoors.js` draws the result into a
  6144 × 768 half-float panorama whenever the sun moves: the clear sky, two decks of cloud
  lit by the sun at their own height, the range, and the air between. The camera, the
  probes, the reflections and the long exposure all read that one panorama, and add the
  sun's disc, the moon, stars and the lake, whose glitter follows Cox and Munk's wave
  slopes. The range is geometry, not a picture: `scripts/bakeStudioTerrain.cjs` raises
  it, wears it down with 420,000 drops of rain, plants some 380,000 trees and stores
  which way each point faces, how far it is and how high the sun must stand to reach it.
  The other tiers keep `alpine-lake.webp`.
- **The sun moves.** After dark, the sun sets behind the ridge over a few seconds and
  stops 6.5° below the horizon, in the blue hour. Under Help, **Sun** puts it anywhere
  from 10° below the horizon to 45° up, always on the same bearing. Shadows, bounced
  light, clouds and exposure follow.
- **The film.** Ultra prints through AgX (`lib/obscura/film.js`), so strong light rolls off
  toward white where a clip would hold sunlit oak at full orange. Contrast is added until
  the Hall's dark and middle tones fall where they do on High. The rooms' air scatters
  0.0009 per metre: beams show against a shaded wall and nowhere else.
- **The frame.** The engine draws a G-buffer and lights it once per pixel. The sun's
  shadow is a 4096 × 2048 map, softened by the sun's own size: the penumbra widens
  with the distance to the blocker. Every studio lamp is computed analytically per
  pixel. For lamp shadows, each pixel traces one ray a frame toward one lamp, chosen by
  how much light it gives there. The visible fraction is accumulated over frames and
  filtered, so the shadows stay free of noise. The sky comes from the panorama.
- **Global illumination.** The fixed geometry (the merged static batches, about
  235,000 triangles) goes into a bounding volume hierarchy built on the CPU with the
  surface-area heuristic. A grid of probes every half metre (40 × 8 × 36, 11,520 in
  all) covers the studio, each at the centre of a half-metre cell so that none sits on
  the floor, the ceiling or an outer wall. Each frame 2,048 of them trace 96 rays into
  the hierarchy, so the whole volume is refreshed every six frames. Every hit is lit by the sun, a lamp
  and the probes themselves, so the light bounces on from frame to frame. A probe
  inside a wall moves out of it, a probe close to a surface moves off it, and a probe
  that is still inside something is switched off. Irradiance and
  distance are stored in octahedral maps, and the distances keep light from leaking
  through walls. Each probe keeps most of its light from pass to pass, so the noise of
  its rays averages out. When a lamp switches or night falls, the probes forget faster
  for a few passes, then settle again. Glowing surfaces (lamp shades, screens, the softbox)
  are re-read every frame, so a lamp that dims takes its glow out of the traced scene
  too. Chrisw is in the traced shadows as a set of capsules.
- **Bounced light at each pixel.** Probes half a metre apart are too coarse for the
  shade under a table. So each half-resolution pixel also sends one ray a frame over its
  own surface and shades what it lands on. Few rays find the sunlit patch that lights a
  room, so pixels share the good ones: each keeps its best path in a reservoir and weighs
  its neighbours' paths too, checking with a second ray that the light can reach it
  (ReSTIR GI, Ouyang et al. 2021). The result is averaged over frames and smoothed by a
  filter that stops at edges (five à-trous passes). The filter allows for shared paths
  not being independent samples. Without that allowance it mistakes noise for detail and
  leaves blotches. The probes still supply every bounce before the last one, and stand in
  where a pixel has no history yet.
- **Pictures on what rays hit.** Fixed surfaces keep their textures for rays: one 256-pixel
  layer per material, filtered by the ray's footprint. A reflection of the rug shows the
  rug, and light bounced from a painting takes its colours.
- **Long exposure.** Stand still for a few frames and Obscura replaces the live estimate
  with a path tracer. It follows up to four bounces from random points in each pixel and
  averages 384 samples. The probes answer only for what comes after the fourth bounce.
  A young average is right but grainy, so each pixel also keeps the spread of its
  samples. Until that noise is too small to see, the average corrects the smooth live
  picture over the surface around it, and replaces it pixel by pixel only where it holds
  detail the noise cannot explain. It exposes one pixel in sixteen each frame at first,
  and more while frames stay quick, so looking around stays smooth. Anything that moves
  starts its own pixels again. The live picture returns the moment you move.
- **Reflections and glass.** Surfaces smoother than 0.55 trace a reflection ray per
  pixel at half resolution, shaded at its hit like a probe ray. The rays are
  accumulated over frames and filtered by roughness. Rougher surfaces take their
  reflections from the probes. Glass, vitrine tops and cover glass are drawn after the
  lighting. Glass smoother than 0.3 traces its own reflection.
- **The camera.** Temporal anti-aliasing jitters the camera by a Halton sequence and
  blends each frame into the history, clipped in YCoCg so moving things don't smear.
  Bloom is a six-level chain mixed in at 4%, so it never adds light. A thin haze
  (0.007 per metre) scatters the sun through the shadow map into shafts at half
  resolution. Dust motes drift in the sunlight. On a display that reports
  `(dynamic-range: high)` the canvas is extended-range `rgba16float`, so the
  highlights keep going above white.
  The meter also finds the average colour of the light, by dividing what matte surfaces
  send back by their own colour. The picture is then balanced 80% of the way an eye in
  that room would adapt (CAT16, with CIECAM16's degree of adaptation), so lamplight stays
  warm without turning everything orange. Last, a bilateral grid measures the brightness
  of each region and brings very bright and very dark ones toward the middle, leaving the
  detail within them alone. That keeps the lake visible through the windows of a dim room.
- **Taking a photograph.** Press **C** or choose **Camera** while walking, on any tier.
  Pick a 24, 35, 50 or 85 mm lens, drag to frame the picture and set the exposure. On
  Ultra you can also open the aperture (f/8 to f/1.4) and click what should be sharp. The
  long exposure samples the whole lens, so the blur is optical, not a filter. A line
  shows how far the picture has developed. **Save photograph** downloads a PNG. **Escape**
  puts the camera away. Expand **Camera study** and opt into **Include settings in the PNG**
  to embed a small, versioned record of lens, aperture, focus and exposure compensation.
  **Read camera study** reads a local PNG and previews those settings; **Apply settings**
  is an explicit action. An open aperture requires Ultra. The default photograph is unchanged.
  The record does not restore viewpoint, scene state, lighting or an exact render; image editors
  may remove it. It is editable metadata, not proof of the image's provenance.
- **Help's lighting controls.** **Diffuse lighting** (and **G**) works on Ultra as on
  the other tiers. **Direct only** leaves the probes' diffuse light out of the picture
  and keeps the reflections. The probes go on tracing, so switching back is immediate.
  **Exposure** adds up to three stops either way after metering.
- **GPU timings.** Where the device has timestamp queries, each pass is timed on the
  GPU and averaged. Open `/studio?tier=ultra&inspect` and read
  `__vantaStudio.debug().ultra.stats.timings` in the console. It reports milliseconds by
  pass (shadow, probes, gbuffer, screen, reflections, lighting, transparent, particles,
  volumetrics, taa, meter, bloom, output) and their total.

## Scenery credits

The folded print uses a 600-pixel copy of `public/autopoiesis/after-you.webp`.
The portrait and leaves reuse the same textures as the framed originals.
The gallery geometry lives in `lib/studio/scene/sculptures.js`. The physical
placements and study routes are in `lib/studio/gallery.js`.

The visible mountain range is an original landscape. Run
`node scripts/renderStudioRange.cjs` after `npm ci` to rebuild
`public/materials/studio/alpine-lake.webp`. The script samples a seeded height
field from the lake outward and shades each visible slope. The 4096 × 768
strip covers 360° of azimuth and 67.5° above the water. Alpha distinguishes
land (128) from sky (255) so the same skyline can be lit two ways. Preserve
that channel when re-encoding the texture. Ultra's range is another landscape:
`node scripts/bakeStudioTerrain.cjs` rebuilds `alpine-ground.webp`, `alpine-relief.webp`
and `lib/studio/scene/alpineRange.json` together, in about 20 seconds. The terrace, grasses, maples and
window frames are geometry. The distant shore stays at infinity.

The following [CC0 assets from Poly Haven](https://polyhaven.com/license) are served from
`public/materials/studio/`. The panorama was tone-mapped from HDR, the plaster tinted,
and the maps resized for the web.

| Studio surface | Source |
| --- | --- |
| Oiled oak | [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) |
| Walnut joinery | [Walnut Veneer](https://polyhaven.com/a/walnut_veneer) |
| Plaster | [Plastered Wall 04](https://polyhaven.com/a/plastered_wall_04) |
| Textile weave | [Fabric Pattern 07](https://polyhaven.com/a/fabric_pattern_07) |
| Environment for the offline daylight bake | [Lakes](https://polyhaven.com/a/lakes) |
| Leather surface grain and finish | [Leather Red 02](https://polyhaven.com/a/leather_red_02) |

The three rug images are public-domain collection photographs released through
[The Metropolitan Museum of Art Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access).
Their backgrounds were removed and the images resized for the studio.

| Room | Museum object |
| --- | --- |
| Hall | [Star Ushak Carpet, 08.235](https://www.metmuseum.org/art/collection/search/445364) |
| Library | [Star Ushak Carpet, 22.100.110](https://www.metmuseum.org/art/collection/search/447568) |
| Recording Studio | [Star Kazak Carpet, 22.100.17](https://www.metmuseum.org/art/collection/search/447483) |

## Runtime

| Tier | Pixel ratio | Shadows | Post-processing | Bounced light | Accent lights | Plate grains | Frame cap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ultra (WebGPU) | ≤ 1.5 | sun 4096 × 2048, soft; lamps traced | TAA, metered exposure and white balance, local tone, bloom, haze | live probes and one traced path per half-resolution pixel; path traced when still | every lamp | 9,000 | none |
| High | ≤ 1.5, 2× MSAA | sun 2048 and key light 1024, soft | GTAO, metering, lens scatter, grade and camera blur | up to 3 bounces | yes | 9,000 | none |
| Balanced | ≤ 1.5 | sun 1024, soft | metering, lens scatter, grade and FXAA | up to 3 bounces | yes | 5,000 | none |
| Light | 1 | cached sun 1024 | none | up to 3 bounces | gallery track and record shelf | 2,200 | 30 fps |

- Phones start on Light. On desktop, reduced motion, at most 4 GB of memory or at most 4 cores selects Balanced.
- Ultra is never chosen automatically. It needs WebGPU, and any failure, including a
  lost device, steps it down to High.
- A frame governor steps down a tier after a sustained run of slow frames, never on a
  single long frame. It never steps back up by itself.
- Graphics can be set by hand under Help.
- Rendering stops while the tab is hidden or the desktop covers the room. Under reduced
  motion it draws only when something changes.
- The renderer requests shader compilation for the initial scene before the first frame.
- Static geometry is merged by material. The library's shelf books share one texture atlas
  for cloth covers, cut page edges and stamped spines. All tiers reuse the static architectural shadow maps
  while the camera moves. High computes screen-space ambient occlusion at half resolution.
- Paintings and frames load progressively, and the room is usable before they arrive.
- Losing the WebGL context switches to the text index.

## Decisions

- **No React Three Fiber, Drei or GSAP.** The site already drives three.js imperatively
  (the archive, the atlas graph), and the studio reuses that archive directly. Most of the
  scene is static merged geometry, so a reconciler would add a second rendering model and
  bundle weight without much benefit. Glides follow routed paths with their own easing,
  which GSAP wouldn't simplify.
- **Post-processing by tier.** High and Balanced share the HDR camera. High
  uses half-resolution ground-truth ambient occlusion and multisampling where
  available. Balanced uses FXAA. Light renders straight to the canvas.
  Transparent and additive layers (glass, light shafts, the archive's gas) are left out of the occlusion so they don't darken what's behind them.
- **The atlas is the atlas.** The computer's Atlas window is `/research` in a frame, not a
  reimplementation, so its provenance distinctions and reading lists can't drift.

## Checks

```sh
npm test
npm run build && npm start &
npm i --no-save playwright-core
node scripts/studioBrowserChecks.js http://localhost:3000
node scripts/studioBrowserChecks.js http://localhost:3000 --no-webgl
node scripts/studioBrowserChecks.js http://localhost:3000 --reduced-motion
node scripts/studioBrowserChecks.js http://localhost:3000 --mobile
node scripts/studioEntryChecks.js http://localhost:3000
node scripts/studioPressEntryChecks.js --live
node scripts/studioHallChecks.js http://localhost:3000
node scripts/studioSculptureChecks.js http://localhost:3000
node scripts/studioLightingChecks.js http://localhost:3000
node scripts/studioSurfaceChecks.js http://localhost:3000
node scripts/studioExposureChecks.js
node scripts/studioUltraChecks.js http://localhost:3000 ultra.png
```

The browser checks cover the intro, walking and collision, the prompt, the computer and
its sandbox, the atlas window, the instruments with and without sound, the consent
contract, the threads, the chord, the record, the archive, the map, the tour, horizontal
overflow, and page errors. They run on the Light tier and wait on positions rather than
timings, because software rendering can manage only a frame or two a second.

The lighting check compares pre-exposure luminance, turns global illumination
off and on, changes exposure, toggles daylight and plays a note. The standalone
exposure check renders known luminances in WebGL, tests the lens response
and verifies that switching tiers releases the render targets.

The Hall check taps the rendered shapes, plays the keyboard and touch controls,
checks the oscillator frequency after consent, switches between light settings and
checks the swing and light print with motion both enabled and reduced. It also
checks both wall displays, camera controls, map focus and the Archive destination.

The Ultra check runs Chromium with WebGPU on its software GPU (SwiftShader), which can't
present a WebGPU canvas. The page reads Ultra's frames back into a 2D canvas instead, so
expect it to take most of an hour. It checks:

- Ultra is not offered without WebGPU, and a GPU that refuses a device leaves the studio
  on High with an announcement.
- Ultra starts with no WebGPU errors. Walking, picking and the night switch work, and
  the exposure settles by day, and at a lower EV100 by night.
- Direct only darkens the picture and the bounce comes back, and +1 EV opens the camera
  a stop.
- The probes hold bounced light, and it falls when the reading lamp goes off.
- Reflections are traced, and every glass surface in view is drawn.
- Ultra stops and starts again across tier changes.
- The archive reaches the picture through the foreign layer.
- A device lost mid-walk drops the studio to High.

To judge a lighting change, photograph the same viewpoints by day and after dark on one
tier and compare them with the previous run. The capture script takes `ultra` as a tier
too:

```sh
node scripts/captureStudioLight.cjs http://localhost:3000 shots high before
ZONES=hall,music node scripts/captureStudioLight.cjs http://localhost:3000 shots medium after
node scripts/captureStudioLight.cjs http://localhost:3000 shots ultra after
```

After changing the walls, worktops or static furniture, run the surface-contact bake
against an up-to-date build or development server. It reads the actual static triangle
batches from `/studio?inspect`. Chromium and Blender with its Python Pillow module are
development tools for this step. Visitors download a single greyscale WebP.

```sh
node scripts/bakeStudioContact.cjs http://localhost:3000
```

### Rebuilding the lighting

The lighting assets are checked in. A normal site build needs no baker.
Run `node scripts/bakeStudioSky.cjs` to regenerate the WebGL sky from the
atmosphere model and the studio’s sun direction.
To regenerate the transport, shadow and reflection assets, start a current
build or development server. Use Node with `playwright-core`, Chromium,
`sharp` and the repository dependencies installed. Set `CHROMIUM_PATH` if
the browser is outside Playwright’s normal installation.

```sh
node scripts/bakeStudioLight.cjs http://localhost:3000 --reuse-surfaces
```

The command first exports the materials, triangles, light positions and UV
charts from `/studio?inspect`. It runs the CPU tracer, computes both visibility
maps and captures the room reflections. It supplies the fresh maps to the
capture browser even if the server still serves the previous static build.
Run `npm run build` again to include the new assets in the export.

To work on a single stage, keep the exported geometry and run these steps
from the repository root.

```sh
node scripts/exportStudioLight.cjs http://localhost:3000 .next/studio-light
node scripts/bakeStudioTransport.cjs .next/studio-light 512
node scripts/bakeStudioVisibility.cjs .next/studio-light
node scripts/bakeStudioReflections.cjs http://localhost:3000
```

After moving walls, windows, lamps or static furniture, omit
`--reuse-surfaces` to refresh the four detailed Cycles lightmaps as well.
That step requires Blender with NumPy, SciPy and Pillow or a Python
installation with those modules and `bpy` supplied through `BLENDER_PYTHON`.
The old Godot probe converter and `daylight.bin` remain for reference.
The renderer loads `transport.bin` and the current bake runs without Godot.

## Known limitations

- The room and its furnishings are modeled. Flat maps supply fine surface relief, and
  the photographic shore has a fixed viewpoint beyond the modeled terrace.
- Changing tier at runtime can't rebuild the archive's geometry, so the detail tier chosen
  at load stays until the next visit.
- The terminal's `research` command uses the catalog's documents without the stored graph.
  The Atlas window has the full graph.
- Spatial audio uses HRTF panning where the browser supports it. Elsewhere sounds play
  unplaced.
- Browser checks use Chromium’s software renderer. Real GPU performance
  varies with screen area, device and graphics tier.
- The tracer assumes static geometry. Moving a lamp requires another bake.
  Changing its power in place can relight the field. Close surfaces on
  opposite sides of a wall can share a sample on the coarse grid.
- Local shadow maps average visibility within each light group at reference
  intensities. Turning a lamp up can reveal approximations where lights
  overlap. The room probes interpolate between the two captured lighting states
  and omit the walking avatar and individual changes to lamp power.
- On Ultra only the fixed geometry (the static batches) and Chrisw's capsules are traced.
  Anything that moves, and the reading lamp's shade, casts no traced shadow or bounce and
  shows in no reflection. The glow of a fixed shade or screen is followed as it changes.
- Ultra's speed has been measured only on a software GPU, where a frame takes seconds.
  Use the per-pass GPU timings on real hardware. The probe budget (2,048 a frame), the
  resolution steps in `lib/studio/quality.js` and the half-resolution passes are the
  levers if a GPU can't keep up.
- While you move, Ultra's bounced light is an estimate from few rays, so fine contact
  shade is soft and small bright sources can shimmer. Standing still resolves it.
- The long exposure limits how bright one path may be, to avoid stray white dots. Very
  concentrated light, such as sun focused by glass, comes out dimmer than it should.
- The aperture blurs only the long exposure. While the camera moves the picture is sharp
  throughout.
- On Ultra, the dust motes are lit by the sun only, so they vanish after dark. Glass and
  other transparent surfaces ignore normal and roughness maps; the studio's glass has
  none.
- The sun is fixed at one hour of one afternoon, except on Ultra, where Help moves it. It
  rises and sets on one bearing, because the ridges' shadows are baked for that bearing.
- Ultra's clouds are two flat decks. They take the sun's colour and shade themselves, but
  cast no shadow on the range or the room, and do not drift.
- The framed desktop shows the room as it was when you sat down; the scene is paused
  behind it, as it was when the desktop covered the whole screen.

### Walking as Chrisw

The opening shot shows Christopher Woodyard’s 6 ft 1 in avatar reading
G. I. Gurdjieff’s *Beelzebub’s Tales to His Grandson* by the desk. Choose
**Enter the Studio** to walk in first person. Press **V**, tap the eye or
use **Help → Walking view** to switch to the shoulder camera. Your movement
drives his stride and your look direction guides his gaze. Object views
keep the framing of the book, screen or instrument.

The studio likeness uses the portrait-based face, 32-joint skeleton, and four texture atlases
from [the Pine Gap character](https://github.com/topherchris420/satellite-vision-scape/tree/49626bf71f56cf6db84c669e6a04accdb5a77865/gta-sa-99-9-percent-sure/assets/character).
Christopher’s front-facing portrait supplies the visible eye and brow detail on the face atlas.
The eyelid and iris textures exclude the colored screen glare, and the smoke-brown and olive
frames are separate geometry. The portrait guides the jaw taper, lip volume and grouped
curls. His GTA-style character reference guides the clothing folds. The avatar scales to 1.8542 metres from the model’s bind-pose bounds.

Once the model loads, choose **Artist portrait** on the opening screen. Chrisw looks up
from his book. The camera stays at eye level while **After dark** changes the light.
Press **Esc** or choose **Back to the Hall** to see him reading again.

| Daylight | After dark |
| --- | --- |
| ![Chrisw in window light with the Archive behind him](screenshots/studio/chrisw-atelier.webp) | ![Lamplight on the frames of Chrisw’s glasses at night](screenshots/studio/chrisw-night.webp) |

Balanced and High sample the scene depth in the final WebGL pass. Twenty samples
soften the background beyond the 1.5 m focal plane, rejecting nearer samples along
the silhouette. The depth texture is allocated on the first close-up. Light keeps
the scene in focus. Ultra uses the High portrait pass for the close-up, then
resumes the same WebGPU session in the Hall. This keeps the Archive behind
Chrisw and preserves the lens, skin and cloth shaders. On WebGL, a small shift in the eye texture follows
the page and a lid moves over each eye. Reduced motion holds the gaze still.

### Rebuilding the portrait and Hall

The Blender pass refines the face, glasses, neck and clothes in bind space.
It follows the 106 original roots, growing a tapered curl and four fine coils from each.
Rounded rims hold slightly convex lenses. The sweater has a rolled edge and the badge
follows the folds of the jacket above four brass buttons. It also replaces the source hands, which were a six-sided box with
four-sided spikes for fingers. Each new hand is a rounded palm with a thenar pad and knuckle
bumps. Its four tapered fingers have joint swellings, fuller pads, nails and domed tips.
They fan and arch slightly, and curve gently toward the palm. A thumb angles away from the
index finger. Each finger is skinned across both finger joints, so it bends at the knuckle
and again mid-finger. The darker back of the hand blends into a lighter palm, using the
existing hand atlas. The open book follows a frame calculated from both wrists so
the fingers stay on the cover as the reader breathes.

The face is subdivided once more than the rest of the head, then sculpted from landmarks
read off the painted atlas, so the shape lines up with the photograph. The soft pyramid
that stood in for a nose becomes a narrow bridge, a rounded tip, alar wings and a
columella. A brow ridge sits over recessed eye sockets with a slight lid bulge. The pass
adds cheekbones with hollows below them, receding temples, an angled jaw, faint nasolabial
folds, full upper and lower lips either side of a mouth line, and a chin. Skin is kept at
least 2.5 mm behind the frames and lenses, so the glasses still rest on the bridge of the
nose. The flat two-sided ear cards become modelled ears. Each has a rolled helix, an
antihelix, a concha bowl, a tragus and a lobe, and its back surface sinks into the head.
The glasses' temple tips are tucked in so they pass behind the ears.

The jaw is widened at its angle and its lower border dropped. The source closed the head
with a fan whose hub rose back into the skull, which read as a long sloping underside.
The hub now sits level with the chin, so the chin meets the throat. The source neck was an
eight-sided tube, thinner than the collar, with the head perched on it. The new neck is
lofted through spline profiles. It is squarer low down and stays inside the shirt
collar, then turns elliptical. The nape rises broad and nearly straight into the base of
the skull, tucked under the occiput, so no ridge shows below the head when he reads. It
carries the larynx, the sternocleidomastoid bands and the trapezius either side of the
nape. Its skin blends between the spine, neck and head joints as the source neck did. Its
UVs keep the atlas's painted shadow under the chin only.

![Before and after the nape fix, from behind and the side, walking, reading and in the portrait.](screenshots/studio/chrisw-neck-before-after.webp)

The same 32 joints drive the new surfaces. The four painted atlases stay embedded.
The GLB has 64,296 vertices and 121,022 triangles. UVs and weights use normalized
16-bit components. Blender casts 32 short rays per vertex and saves the local
occlusion as normalized bytes in `COLOR_0`. This preserves shade under the chin,
inside the collar and between curls as the room moves from day to night.

To rebuild from the original model, run from the repository root with Blender 4.3.2.
The script checks the input digest because its pattern pieces depend on the source vertex order.

```sh
git show 8d063208dc0d03154511e2972839d014da905b2d:public/models/studio/chrisw.glb > /tmp/chrisw-source.glb
blender -b --factory-startup --python-exit-code 1 --python scripts/tailorChrisw.py -- /tmp/chrisw-source.glb public/models/studio/chrisw.glb
node --test tests/studioAtelier.test.js
```

The floor lamp beside the Library door comes from a private Higgsfield 3D
Blender study. The 18 profiles in `lib/studio/scene/atelierLamp.json` describe
radius and height in metres, with a flute count and radial depth. The studio
turns them into the same brass, iron and opal batches used elsewhere in the Hall.
No account or external asset request is needed at runtime.

The north windows cast warm light through dust by day and cool light at night.
The surface shader measures the length of the visible ray inside each beam
up to the object it hits. This approximates scattering without a full-screen
ray march. After changing the woodwork, lamp or desk, rebuild surface contact
with the bake command above.

The WebGL floor and rugs use the same ten joint segments as Ultra to cast a
moving body shadow. This attenuates direct light without redrawing the static
shadow maps. The oak boards catch light along the joints, and light through the
linen varies across each fold. A third maple leans over the terrace beside
the window seat, leaving the path of the sun over the lake open.

![Moonlight and the fluted opal lamp at the Library doorway in the Hall.](screenshots/studio/atelier-night.webp)

## Workbench: compass, paper and a listening plate

**Open the compass study** from the Workbench, or select it from the Index.
It is the small cream drafting board on the south bench. Step a fixed radius
around the circle; after six equal chords the polygon closes. Lift the blotter
to find three original studio notes, linking the repeated construction to
the Monochord, the plate and DRR's competing explanations. The board and panel
use the same geometry. The shelf note and instrument remain usable in the text
studio and do not require sounds, scrolling animation or WebGL.

The **resonance plate** keeps the existing oscillator, synth patch and sand
simulation. Its new in-panel view samples nodal lines in the same idealized
model, including in the text studio. **Use microphone** is a separate, explicit
choice. The browser analyzes a dominant tone and its level locally and uses
those to drive the model. Quiet or broadly spread audio does not select a
pitch. Nothing is recorded, uploaded, or played back. The microphone stops
on panel close, tab hide or explicit stop, including when a delayed permission
request finishes after the panel has closed. An unavailable or denied mic leaves
the original oscillator available. This is a sound-driven model, not a
measurement of the natural modes of any real plate.

With Studio Sound enabled, **Room tone** under the blotter adds a quiet,
procedurally generated air loop from the direction of the north window. It
stays off by default, pauses out of view and during the record, and disables
when Studio Sound is turned off. The text studio gets the same loop without a
3D location. No ambience asset is fetched.

Chrisw carries *Beelzebub's Tales to His
Grandson* in the opening. Let him stand quietly facing the right edge of
the Hall desk, the Library's reading table, the synth, or the north window to
see short context-specific writing, reading, silent musical gestures or
reflection. Input takes precedence; no avatar gesture moves the camera or
plays a note. Reduced motion holds the initial reading pose and disables the
idle sequence. This is one responsive avatar, not a roaming non-player character.

Standing still, Chrisw keeps his weight on one leg. His hips drop on the free side and his
shoulders tilt the other way. Every 6 to 14 seconds he shifts onto the other leg, and
usually resettles the freed foot with a small step. Each foot stays planted in place:
two-bone leg IK reaches down to it, so the hips can sway without the shoes sliding. He breathes
about 12 times a minute, with the inhale quicker than the exhale. His chest, shoulders and
belly move with each breath. His arms hang with soft elbows and half-curled fingers. When the
view turns, his head turns first and his body follows. Now and then he glances around. A fixed
random seed keeps this repeatable. Reduced motion keeps the relaxed stance but stops the
breathing, sway, weight shifts and glances.

Sources: [Euclid IV.15 and its manuscript witness](https://www.claymath.org/library/historical/euclid/book04.html);
[Chladni's 1787 copperplate study](https://www.e-rara.ch/zut/content/titleinfo/1308214);
[Smithsonian demonstration](https://amhistory.si.edu/science/chladni.htm).
[Veselý's 2016 book](https://katalog.recek.nkp.cz/titles/87527caa-99df-4f0f-84a1-5acc1642694c)
informs the notebook's questioning voice. The notebook is original text,
not a quotation from Veselý or a scientific claim about hermeticism.

### Workbench checks

```sh
npm ci
npm test
npm run build
# Optional browser test: install Playwright separately from the app dependencies.
# Set CHROMIUM_PATH if using a system browser.
STUDIO_EXPORT_ROOT=out node scripts/studioWorkbenchChecks.js
```

Optional browser settings: point `STUDIO_FAKE_MIC_WAV` to a local mono 240 Hz
test signal for the capture/teardown check; point `STUDIO_BASELINE_ROOT` to
an export of the previous checkout for an equivalent rendered-plate sample;
and `STUDIO_SCREENSHOTS` to an output directory to save browser stills.
Use `STUDIO_TEXT_ONLY=1` for the focused text-studio checks, and
`STUDIO_REDUCED_MOTION=1` for a desktop WebGL run without ambient motion.

![The drafting board and completed compass construction in the desktop 3D studio.](screenshots/studio/workbench-compass.webp)

![The driven 3D sand plate and its in-panel nodal diagram.](screenshots/studio/workbench-plate.webp)

[Opening with Chrisw and the original book](screenshots/studio/workbench-studio-entry.webp) ·
[Phone-width text studio capture](screenshots/studio/workbench-phone-text.webp).
Browser checks used Chromium with desktop software WebGL, a keyboard, a separate
emulated touch viewport with reduced motion and WebGL deliberately disabled, and
a fake 240 Hz microphone source. Desktop pictures were captured with reduced
motion. Real-device framerate was not measured. The checks verified programmatic focus, the six-step construction,
the notebook and its links, explicit sound and microphone choices, cancellation
during a pending permission request, teardown on leaving the plate, and
continued oscillator use after permission denial. These are browser checks,
not verification on physical phone hardware.

The Light tier now simulates only the 2,200 displayed grains, rather than
stepping all 9,000 on every driven frame. Balanced simulates 5,000 and High
keeps the full 9,000. A local Node microbenchmark (nine runs of 120 steps
after a 20-step warm-up) measured 2.35 ms at 9,000 grains, 1.48 ms at 5,000,
and 0.64 ms at 2,200. A second run of
`node scripts/benchStudioPlate.js` measured 3.11, 1.30 and 0.53 ms respectively
during concurrent browser checks. This is the grain update only, not an FPS
claim. Across the whole static export, the total gzip-compressed JavaScript
chunks grew by 6,985 bytes; this is not a per-route transfer measurement.
The microphone reads at most every 150 ms, with a change threshold before it
updates the scene, and the small SVG contour is recomputed only on mode change.

### The loose leaf

Once the compass closes, lift the blotter and unfold the loose leaf. It is an
original note you can read without solving anything. The pencil clue points to
a second reading; **Read the margin** explains the rule and highlights the
actual letters, and the note can point you to the existing resonance plate.
The ordinary Sound leaf and Workbench index lead to the plate without the
puzzle. Unfolding or reading does not enable audio or the microphone.

The paper uses an acrostic inspired by the layered reading of Johannes
Trithemius's [1608 `Steganographia` edition](https://search.rsl.ru/ru/record/01003402176).
It is original text, not a transcription or a reconstruction of one of his
ciphers. See [Reeds's historical cryptanalysis](https://www.tandfonline.com/doi/abs/10.1080/0161-119891886948).
