# The Boat Deck

`/boat-deck` walks the boat deck of *A Name in October*'s ship in the first person, at 11:40 p.m. on 14 April 1912, drawn by Obscura (`lib/obscura`), vanta's own WebGPU engine. The scene code is in `lib/titanic/`.

## Light in physical units (HDR)

Every value the engine carries is radiance in nits, in half-float buffers, from the G-buffer to the bloom.

- **Lamps:** the 62 lamps of the deck plan are 16 cd bulbs at 2400 K, with inverse-square falloff (`photometry.js`).
- **Glowing surfaces:** lamp globes at 629 nits (16 cd over a 9 cm frosted globe), lit windows at 6 nits.
- **Sky:** airglow of 21.8 mag per square arcsecond at the zenith, about 2×10⁻⁴ nits (`astronomy.js`, `sky.js`).
- **Camera:** the picture is metered from a histogram, exposed as EV100, and finished with the Khronos PBR Neutral curve. The eye's adaptation is held between EV100 −2.5 (stars visible) and 6. White balance is 3300 K, applied to every light source, which is the same as balancing the camera.

## Bounced light (GI)

- **Scene for tracing:** the set's 211,000 static triangles go into a BVH on the GPU.
- **Probe volume:** 18,000 probes cover the boat deck at 1.2 m spacing (DDGI style). Each probe traces 96 rays a cycle and keeps irradiance and depth moments in octahedral maps, so light does not leak through walls.
- **What the rays see:** a ray that hits a surface shades it with the lamps and the previous bounce. A ray that escapes sees the sky shader, so starlight and lit windows reach the deck as bounced light.
- **Lamp shadows:** these are traced too, as a ratio estimator that picks one lamp per pixel in proportion to its light.
- **Reflections:** reflections on varnish, brass and the sea are traced through the same BVH.

## The night itself

`astronomy.js` turns the ship's position (41°44'N 49°57'W), ship's time and heading (266°) into the sidereal time and the celestial frame.

- **Stars:** the brightest are placed from the catalogue (J2000). The rest are random in equal-area cells, with the real sky's counts to magnitude 7.5. Each is a point of known illuminance spread over a seeing-limited point spread function, dimmed and reddened by air mass.
- **Milky Way:** placed from the galactic pole at the ship's sidereal time.
- **Sea:** flat calm. Below the horizon's 7.6′ dip, the sea reflects the sky by water's Fresnel reflectance, with a faint swell.

## Checking it

`scripts/boatDeckBrowserChecks.js` runs in CI (`.github/workflows/boat-deck.yml`). It uses headless Chrome on SwiftShader, at desktop and phone widths. The frame times there are a software GPU's. On a real GPU, press F on the page for frame and per-pass times.
