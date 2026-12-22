# The Boat Deck

`/boat-deck` walks the boat deck of *A Name in October*'s ship in the first person, at 11:40 p.m. on 14 April 1912, drawn by Obscura (`lib/obscura`), vanta's own WebGPU engine. The scene code is in `lib/titanic/`.

## Light in physical units (HDR)

Every value the engine carries is radiance in nits, in half-float buffers, from the G-buffer to the bloom.

- **Lamps:** the 62 lamps of the deck plan are 16 cd bulbs at 2400 K, with inverse-square falloff (`photometry.js`).
- **The band's lantern:** those lamps are all behind the musicians, so a crew work lamp hangs in front of them (`lantern.js`): four of the same bulbs (64 cd) under an enamelled hood, on a line from boat 8's davit to the corner of the first-class entrance. It is an invention for this scene, not a record of the ship. On John's face it gives about three quarters of the light the wall lamps put on his back, and John's close-up is opened half a stop rather than one and a half.
- **John reads the letter:** the original gave the band two clips, and both keep his violin at his chin. A third (`reading.js`) is worked out from his bones as he loads: the violin goes under his right arm, the bow hangs from that hand, and he holds the letter up in his left. His head follows the lines down the page and, in the last second of the close-up, comes up from it. The sheet has the letter's own words on it as pen strokes, too small to read, showing faintly through the back. His eyes are painted on, so his head does most of the looking.
- **Glowing surfaces:** lamp globes at 629 nits (16 cd over a 9 cm frosted globe), lit windows at 6 nits.
- **Sky:** airglow of 21.8 mag per square arcsecond at the zenith, about 2×10⁻⁴ nits (`astronomy.js`, `sky.js`).
- **Camera:** the picture is metered from a histogram, exposed as EV100, and finished with the Khronos PBR Neutral curve. The eye's adaptation is held between EV100 −2.5 (stars visible) and 6. White balance is 3300 K, applied to every light source, which is the same as balancing the camera.

## Bounced light (GI)

- **Scene for tracing:** the set's 211,000 static triangles go into a BVH on the GPU.
- **Probe volume:** 18,000 probes cover the boat deck at 1.2 m spacing (DDGI style). Each probe traces 96 rays a cycle and keeps irradiance and depth moments in octahedral maps, so light does not leak through walls.
- **What the rays see:** a ray that hits a surface shades it with the lamps and the previous bounce. A ray that escapes sees the sky shader, so starlight and lit windows reach the deck as bounced light.
- **Lamp shadows:** these are traced too, as a ratio estimator that picks one lamp per pixel in proportion to its light.
- **Reflections:** reflections on varnish, brass and the sea are traced through the same BVH.

## Smoke, air and the eye

- **Collars:** three of the band wear heads made apart from their bodies. The generator folds a collar every 2 cm and paints shirt over waistcoat, and rigged by height the top of a collar used to come off with the old head. `scripts/dressCast.py` now tells cloth from skin by its paint, keeps the collar whole and on the chest, refines and smooths its folds, and gives each place near the edges the cloth most of its neighbours are. In the game the new neck leans back 5 cm to go down inside (`heads.js`). The three in lifejackets are left as generated: smoothing would open the crease between jacket and coat.
- **Funnel smoke:** each of the three working funnels trails a plume aft (the 11.6 m/s apparent wind from dead ahead), a Gaussian tube that widens 7 cm per metre and thins as it spreads, keeping its mass across each section. Coal smoke absorbs more than it scatters (albedo 0.25). It is lit from below by the deck lamps, four drawn at random per step and weighted up so the estimate is unbiased, and from above by the night sky's 0.002 lux. Where it passes in front of the stars, it hides them.
- **Lamp light in the air:** clear maritime air (about 40 km visibility) scatters a little of every lamp toward the eye, integrated along each view ray in closed form.
- **The eye's glare:** the bloom chain now follows the CIE general glare spread function (`lib/obscura/glare.js`) for a 30-year-old with brown eyes. Each blur scale carries the share of a point's light the eye scatters into its ring of angles, outside the central 0.2°. That is the light that surrounds a lamp at night. The studio keeps its old even bloom.
- **Lit windows:** the cabins' windows show drawn curtains lit from behind, so they read as rooms and not as flat panels of light.

## Photographed surfaces

The deck planking, white paint, dark steel, teak, canvas and cabin curtains take photographs made with Higgsfield (`public/titanic/textures/`). `scripts/preparePhotoTextures.py` turns each into maps the engine reads: a grey detail map that multiplies the material's own colour (so the palette in `photometry.js` still sets the colour), a roughness scale, a tangent-space normal map from the photograph's fine relief, and for the curtains an emission map. Where a photograph's edges don't meet, the script cross-fades its last eighth into its first so it tiles without a seam. `lib/titanic/ship.js` reads `manifest.json` and falls back to the generated maps when a file is missing.

## The sea at 22.5 knots

`scripts/bakeKelvinWake.py` bakes the ship's own waves from first principles. In the ship's frame each plane wave travelling at angle θ to the course must keep pace, so on deep water its wavenumber is g/(U cos θ)². Summed over θ from a crest at the bow and a trough at the stern, that gives Kelvin's pattern: transverse waves about 86 m long astern and divergent waves along the 19.47° wedge, with the steepest slope set to 0.075. The bake also lays foam where the bow wave breaks along the forward hull and in the propeller wake astern. The sea around the ship takes these maps (`public/titanic/sea/`), so the stars' reflections break up inside the wake and stay sharp outside it.

## The night itself

`astronomy.js` turns the ship's position (41°44'N 49°57'W), ship's time and heading (266°) into the sidereal time and the celestial frame.

- **Stars:** the brightest are placed from the catalogue (J2000). The rest are random in equal-area cells, with the real sky's counts to magnitude 7.5. Each is a point of known illuminance spread over a seeing-limited point spread function, dimmed and reddened by air mass.
- **Milky Way:** placed from the galactic pole at the ship's sidereal time.
- **Sea:** flat calm. Below the horizon's 7.6′ dip, the sea reflects the sky by water's Fresnel reflectance, with a faint swell.

## Checking it

`scripts/boatDeckBrowserChecks.js` runs in CI (`.github/workflows/boat-deck.yml`). It uses headless Chrome on SwiftShader, at desktop and phone widths. The frame times there are a software GPU's. On a real GPU, press F on the page for frame and per-pass times.
