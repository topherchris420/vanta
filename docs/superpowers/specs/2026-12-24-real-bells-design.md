# Real bells

Status: built on the owner's open brief ("hyper realistic with physics, gravity, slight natural sway, photorealistic first-person experience you can get running in a browser... how far we can push with HDR and a global illumination system built from first principles"). For review in the pull request.

Date: 2026-12-24

## What was there

Five pictures of bells, hung on CSS lines. A strike ran the same keyframes on each of them. They could not catch each other's light, or be looked at from anywhere but the front.

## What is there now

The same five silhouettes, in the same places, as real objects. Each is turned metal and blown glass, hung on a cord, in a room with windows. Nothing is a picture and nothing is baked. It is drawn with WebGPU directly: no library, no light map, no environment image.

Three decisions hold it together.

1. **The screen is a window.** The picture is worked out for an eye at arm's length from the glass. Anything hanging in the plane of the page lands on exactly the pixel the layout gave it, so the labels stay under the bells, and moving the pointer (or tipping a phone) looks round the side of them.
2. **Light adds.** Twice the lamp is twice the light everywhere it reaches, however often it has bounced. So the engine solves seven problems that hardly change: each lamp alone, the sky alone, and what burns in the room alone. Every frame mixes the seven. A lamp that flares when its bell is struck is in every reflection and on every wall in that same frame.
3. **One set of physics.** The pendulums move the drawn bells, and they move the five stills on browsers that cannot draw them.

## How it works

| Part | What it is | File |
| --- | --- | --- |
| Shape | Turned outlines in millimetres, spun about the axis, with pleats in whole multiples of the note's lobes | `lib/bells/profiles.js` |
| Motion | Cord, bell and tongue as three links free to swing any way, solved whole at 240 steps a second. Gravity, hinge friction, air drag, a draught that crosses the row, blows, bells that meet, a wall | `lib/bells/pendulum.js` |
| Materials | A black-body lamp (5,000 K). Clear coloured glass over white opal. Gold from its measured refractive index. Fresnel's equations throughout | `lib/bells/optics.js` |
| Eye | The window, the room, and the step between them | `lib/bells/view.js` |
| Light | Irradiance learned on 10,944 patches of the bells and the room, by tracing rays, with every bounce. Then sharp reflections, up to four deep, traced for every pixel | `lib/bells/shaders.js` |
| Picture | Frames averaged along the bells' true motion, glare, dust in the air, and a shoulder that leaves everything below 0.7 alone | `lib/bells/renderer.js` |
| Behaviour | Where the layout hangs them, what a visitor does to them, how bright things are, when to sleep | `lib/bells/session.js` |

**HDR.** The whole picture is worked out in linear light. Where the browser and the screen both allow it, the canvas is set to extended range and a struck bell can go up to four times paper white. Elsewhere the same picture eases under white. The two are identical below 0.7.

**The coloured glass is a prediction.** Cased glass is a thin coloured skin over white. By day you see light that has been through the skin twice, and lit you see light that has been through it once, so a lit bell is a paler colour than an unlit one. Given only each note's `lamp` colour, that comes out within a shade of the `ink` its name is printed in. `tests/bells.test.js` holds it to that.

## What a visitor can do

- Watch them hang. The air moves them by a degree or so.
- Strike one, anywhere on it. It swings the way it was pushed and burns.
- Take hold of one and let it go. That is not a strike.
- Move a hand through them and they stir.
- **Stand among them.** The window opens and you are in the room at night, with the lamps lit and the sand on the floor. Drag to look, tap the floor or use the arrow keys to walk, walk into a bell and it gives way. Step back, or Escape, returns you to the button you came from.

## Rules

- The page comes first. The stills are in the HTML, and the engine loads when the browser is idle. It fades in over them when its light has settled.
- No WebGPU, a software adapter, a lost device, or frames that stay slow: the stills, swinging by the same physics.
- Reduced motion: one finished picture. Nothing sways, and a strike changes only the light.
- Out of sight or in a hidden tab, nothing runs. On a phone the air goes still after 14 quiet seconds, until something is touched.
- If frames run late the picture gives up pixels in three steps, and never asks for them back.
- The canvas is decoration. The five buttons, their names, keyboard behaviour and the links without scripts are what they were.

## How it was checked

- **The furnace test.** In a room where every surface glows and reflects a half, each must receive exactly pi. All sixteen surfaces come out within 0.1% (`scripts/bellsBrowserChecks.js`, `light`).
- Twenty unit tests: energy kept without friction, periods against the simple pendulum, how far the draught can move a bell, collisions that never add energy, Fresnel, scattering, and the window landing on its pixels.
- Browser checks on a desktop and a phone: strike, pull, keyboard, the room and back, reduced motion, and no WebGPU.
- The page's own canvas, looked at in a browser that can present one, in ordinary and extended range (`present`). With all five lamps flaring, the extended picture reached 2.8 times white.

## What it costs

- About 1.4 MB of light, plus the picture, in graphics memory. No new dependency, and no new download but the script and the five stills, which are redrawn by the engine and a little lighter than before.
- **It has only been run on a software renderer.** The pictures are the engine's own. How fast it runs on real graphics hardware, and how it looks on an HDR screen, still have to be seen. If it is too slow somewhere, the visitor gets the stills.

## Not in scope

The sand plate behind the page keeps its own renderer, and the studio keeps its own chimes. The lamps here do not light the page's sand.
