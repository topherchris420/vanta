# Bent light

Status: built on the owner's open brief ("Use https://github.com/effekseer/Effekseer/ to elevate and improve the hyperrealism of the black holes in the website"). For review in the pull request.

Date: 2026-12-28

## What was there

One renderer, `lib/eventHorizonArchive.js`, shown twice: at the door to the atlas on the home page, and in an instrument in the studio. It was four drawings laid over each other. A flat ring was the disk. A picture on a card facing the camera was the bent image of its far side. A black ball was the shadow, and a mint circle the photon ring.

They could not agree. The circle ran across the front of the disk, the arch never met the disk it was an image of, and at eye height in the studio the disk was a line.

## What is there now

One disk, and light that bends. Every pixel sends a ray backwards past the hole. If it falls in, the pixel is black. Where it crosses the disk it collects the light of the gas there. If it gets away it finds a star, in the wrong place.

The arch, the crescent below and the photon ring are not drawn. They are the same disk met a second and a third time. A clump falling in shows up in all of them.

## What Effekseer does, and what it cannot

Effekseer is a particle engine. It draws in flat space, so on its own it could only put sparks in front of a black hole.

So it is the gas. It draws the disk from straight above into a texture nobody sees, and the shader looks that texture up wherever a bent ray crosses the disk. Three things follow:

- The effects are ordinary Effekseer projects. They open in its editor, and what it saves plays on the site.
- Colour in them is a message: red is glowing gas, green is extra heat, blue is cold dust.
- Choosing an index model plays a second effect: a clump comes in from the rim under the index, winds in, and lights the inner edge.

## Approaches

1. **Effekseer sprites over the old drawing.** The least work. The new gas would lie flat across a hole that bends everything else, which is the fault already there.
2. **Bent light with a disk made of noise.** One download fewer. But nothing can happen in noise: no clump, no flare, nothing to open and change. It is what a visitor gets if Effekseer does not load.
3. **Effekseer draws the gas, and bent light shows it.** Chosen. It costs a runtime of about 400 KB compressed, fetched only where the live picture runs.

## What is computed and what is illustration

| Computed | Illustration |
| --- | --- |
| The path of each ray, for a black hole that does not spin | How the gas is distributed, and its detail |
| The size of the shadow, from any distance | The temperature: about 6,500 K at its hottest, and thousands of times too cool, so that there is a colour to see |
| The inner edge of the disk, at the last stable orbit | How fast it all turns |
| How speeds fall off with distance (Kepler) | How opaque and how thick the disk is |
| The shift in colour and brightness from motion and gravity | The index, the infall, the lattice, the bits |

Two effects are left out. Light takes no time to cross the scene, and in the studio the room behind the hole is not bent, only the disk.

## How it works

| Part | File |
| --- | --- |
| Radii and speeds, shared by the shader, the runtime and the effects | `lib/blackHole/disk.json` |
| The equation of a light ray and the shift, in JavaScript and GLSL | `lib/blackHole/geodesic.js` |
| The picture | `lib/blackHole/hole.js` |
| Effekseer: loading, stepping, drawing into the texture | `lib/blackHole/gas.js` |
| The home page's camera: linear light, glare, film curve | `lib/blackHole/exposure.js` |
| The effects and how to change them | `scripts/effekseer/` |

The studio already had a camera, so there the hole hands over linear light.

## Rules

- The disk is there at once, made of noise, and turns into Effekseer's gas over a second or so when that has loaded. If it never loads, nothing else changes.
- Phones, reduced motion and no WebGL get the stills, and download none of Effekseer. The stills and the sharing card are the new renderer's own.
- Drawing the gas is the dearest step, so it is drawn about eight times a second. In between, the shader carries the last drawing round, each radius at its own speed. While a clump falls in it is drawn every other frame.
- Nothing here opens a sound device. Effekseer's runtime does so as it starts, so it is handed a silent graph instead (`withoutSound` in `gas.js`). The effects have no sound.
- If the home page's frames run late it gives up pixels in two steps. If half of them are still too many, it shows the still.
- Every way of using it is as it was: the same buttons, names, keyboard path and link into the atlas.

## Changed along the way

- The infall goes round the same way as the disk. It went the other way.
- In the studio, points of infall are sized to the model. They were three times too large.
- With reduced motion, a write in the studio never faded, because its clock stands still. It is now shown finished.
- The instrument's glass no longer lays a grey veil over the shadow, and its lamp is the colour of the disk.
- The lattice is fainter at rest, and as bright as before when something is written.
- When the home page falls back to a still, the stopped canvas is really hidden. three.js sets `display` on the canvas itself, so the stylesheet's rule had no effect and the last frame stayed on top.

## How it was checked

- Unit tests: the shadow's edge against the exact formula at four distances and both step sizes (within 0.1%), the bending of starlight against Einstein's angle (within 1%), the photon sphere, and the shift.
- The gas, measured: it turns the way the shader expects, at close to Kepler's rate. Carrying a drawing round for 0.8 s lands closer to a fresh one than leaving it still, and turning it the wrong way lands further off.
- A machine made too slow on purpose: the home page gave up pixels twice, then showed the still, with no errors.
- No sound device is opened on the home page or in the studio with Effekseer running.
- Looked at on the home page, as a phone sees it, and with Effekseer blocked. In the studio: High by day from the front, the side and behind; Balanced at night, near and far; Light and Ultra from the door.

## What it costs

- About 480 KB compressed, on the pages and devices that run the live picture.
- Far more work per pixel than before. **It has only been run on a software renderer**, where a home page frame went from about 23 ms to about 210 ms before the page starts giving up pixels. A graphics card is much better at this kind of work, but how fast it runs on real ones still has to be seen.

## Not in scope

`components/VantaEffect.js` has a black hole in it too, but no page uses it. The site mark is still the archive's horizon, and is unchanged.
