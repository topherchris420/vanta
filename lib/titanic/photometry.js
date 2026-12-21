// The boat deck's light and surfaces in physical terms. Pure, so it is
// checked in node.
//
// Lamps: the ship was lit by some ten thousand incandescent lamps, most of
// them small metal-filament bulbs; on the boat deck they sat in bulkhead
// fittings on the deckhouse walls. Each is taken as 16 candlepower (about
// 16 cd) at 2400 K, a bare bulb: the wall behind it is in the set, so the
// light it throws back is computed, not assumed.
//
// Surfaces: each of the set's palette names becomes a physically based
// material: albedo from the palette, roughness and metalness for what the
// thing was made of, a clear coat for varnish, emission in nits for what
// glows. Windows are lit rooms seen through glass: about 30 nits, as a
// lit window looks from outside at night.
const { blackbody } = require("./astronomy");

const LAMP = {
  candela: 16,
  kelvin: 2400,
  // The bulb's radius in metres (soft shadow edges and widened highlights).
  radius: 0.035,
  // Inverse-square to where it gives a fiftieth of a lux.
  get range() {
    return Math.sqrt(this.candela / 0.02);
  },
};

const lampColour = () => blackbody(LAMP.kelvin).map((c) => c * LAMP.candela);

// What glows (opal globes, lit windows, the skylights) is lit from within
// by lamps: a black body at their temperature, at unit luminance, so a
// material's nits are its own.
const glowColour = (kelvin = LAMP.kelvin) => blackbody(kelvin);

// What a 16 cd bulb looks like through a frosted globe of 9 cm radius: its
// intensity over the globe's projected area.
const globeNits = (candela = LAMP.candela, radius = 0.09) => candela / (Math.PI * radius * radius);

// The camera's white balance: a photographer on this deck would set it for
// tungsten, a little cooler than the lamps, so they stay warm without
// turning everything orange. The camera balances (lib/obscura/film.js, a
// CAT16 adaptation); the light itself keeps its own colour.
const CAMERA_WHITE_KELVIN = 3300;

// kind picks the procedural detail (lib/titanic/textures.js).
const MATERIALS = {
  boards: { kind: "deck", roughness: 0.72 },
  teak: { kind: "wood", roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.18 },
  varnish: { kind: "wood", roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12 },
  oak: { kind: "wood", roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.2 },
  cedar: { kind: "wood", roughness: 0.5 },
  tan: { kind: "wood", roughness: 0.5 },
  pot: { kind: "wood", roughness: 0.6 },
  ivory: { kind: "paint", roughness: 0.42 },
  rail: { kind: "paint", roughness: 0.38 },
  china: { kind: "paint", roughness: 0.3 },
  grey: { kind: "paint", roughness: 0.5 },
  linen: { kind: "cloth", roughness: 0.85 },
  paint: { kind: "paint", roughness: 0.5 },
  buff: { kind: "paint", roughness: 0.55 },
  sheer: { kind: "paint", roughness: 0.4 },
  hull: { kind: "paint", roughness: 0.38 },
  waterline: { kind: "paint", roughness: 0.55 },
  red: { kind: "paint", roughness: 0.45 },
  green: { kind: "paint", roughness: 0.45 },
  blue: { kind: "paint", roughness: 0.45 },
  slate: { kind: "paint", roughness: 0.5 },
  // Painted steel fittings: davits, winches, ventilators' iron.
  iron: { kind: "steel", roughness: 0.5, metalness: 0.15 },
  dark: { kind: "steel", roughness: 0.55 },
  black: { kind: "steel", roughness: 0.5 },
  deep: { kind: "steel", roughness: 0.55 },
  coal: { kind: "steel", roughness: 0.85 },
  ink: { kind: "steel", roughness: 0.6 },
  bronze: { kind: "metal", roughness: 0.42, metalness: 1 },
  brass: { kind: "metal", roughness: 0.3, metalness: 1 },
  gold: { kind: "metal", roughness: 0.32, metalness: 1 },
  silver: { kind: "metal", roughness: 0.28, metalness: 1 },
  copper: { kind: "metal", roughness: 0.4, metalness: 1 },
  rope: { kind: "cloth", roughness: 0.92 },
  cord: { kind: "cloth", roughness: 0.9 },
  canvas: { kind: "cloth", roughness: 0.88 },
  wool: { kind: "cloth", roughness: 0.95 },
  leather: { kind: "cloth", roughness: 0.6 },
  paper: { kind: "cloth", roughness: 0.85 },
  ivorypaper: { kind: "cloth", roughness: 0.85 },
  glass: { kind: "glass", roughness: 0.04 },
  ruby: { kind: "glass", roughness: 0.1 },
  wine: { kind: "cloth", roughness: 0.7 },
  oxblood: { kind: "cloth", roughness: 0.7 },
  // Light sources, in nits per unit of their colour.
  // Lit rooms behind glass and curtains, and the opal skylights over them,
  // by their lamps' colour.
  // Curtained: lib/titanic/textures.js draws the curtains, whose folds pass
  // between a third and all of this.
  cabin: { kind: "glow", roughness: 0.1, nits: 6, kelvin: 2600, curtain: true },
  opal: { kind: "glow", roughness: 0.1, nits: 6, kelvin: 2700 },
  // A lamp's own globe: drawn as glass, so it does not shadow its bulb.
  flame: { kind: "glow", roughness: 0.1, nits: globeNits(), kelvin: LAMP.kelvin, glass: true },
  // A bare bulb of 3 cm radius in the band's lantern (lib/titanic/lantern.js).
  bulb: { kind: "glow", roughness: 0.1, nits: globeNits(LAMP.candela, 0.03), kelvin: LAMP.kelvin, glass: true },
};

const FALLBACK = { kind: "paint", roughness: 0.5 };
const materialFor = (name) => MATERIALS[name] ?? FALLBACK;

// Rounded edges by kind of surface (lib/obscura/bevel.js): the fillet's
// radius in metres, and how far paint is worn through at the edges. The
// ship is five days into her maiden voyage, so her paint is nearly new:
// worn only on the steel fittings the crew handle.
const SURFACES = {
  paint: { bevel: 0.004, wear: 0.03 },
  steel: { bevel: 0.003, wear: 0.2 },
  wood: { bevel: 0.006, wear: 0 },
  deck: { bevel: 0.002, wear: 0 },
  metal: { bevel: 0.0015, wear: 0 },
  cloth: { bevel: 0.008, wear: 0 },
  glow: { bevel: 0.002, wear: 0 },
  glass: { bevel: 0, wear: 0 },
};
// A teak caprail is planed round; varnished joinery a little less.
const EDGES = { teak: { bevel: 0.015 }, varnish: { bevel: 0.01 } };
const surfaceFor = (name) => ({ ...(SURFACES[materialFor(name).kind] ?? SURFACES.paint), ...EDGES[name] });

// The water: deep ocean seen at night sends back almost nothing but its
// Fresnel reflection; flat calm, so nearly a mirror.
const SEA = { level: -17.2, albedo: [0.004, 0.006, 0.008], roughness: 0.02 };

// Exposure, as a camera on a dark deck: it follows the meter, a little
// short of it (night should still look like night), and only so far: it
// will not open beyond EV100 -2.5, where the stars stand out, nor close past
// 6. As a photographer at night would, it closes further when the lit
// surfaces would burn out: the meter's highlight (the luminance 97 per cent
// of the frame lies below, so the bulbs themselves may clip) is held to
// `highlight` of full scale.
// `backlight`: stops a camera opens for a face against lamps, over what it
// would set, as its backlight compensation does: half a stop, since the
// lantern hung before the band (lib/titanic/lantern.js) lights his face.
const EXPOSURE = { bias: -0.6, min: -2.5, max: 6, start: 2.5, highlight: 0.6, backlight: 0.5 };
// The lowest EV100 at which `nits` exposes to at most `limit` of full scale
// (exposure = 1 / (1.2 * 2^EV), units.js).
const protectedEv100 = (nits, limit = EXPOSURE.highlight) => Math.log2(nits / (1.2 * limit));
function heldEv100(metered, highlight = null, { backlit = false } = {}) {
  let ev = Number.isFinite(metered) ? metered + EXPOSURE.bias : EXPOSURE.start;
  if (highlight > 0) ev = Math.max(ev, protectedEv100(highlight));
  const held = Math.min(EXPOSURE.max, Math.max(EXPOSURE.min, ev));
  return backlit ? Math.max(EXPOSURE.min, held - EXPOSURE.backlight) : held;
}

module.exports = { CAMERA_WHITE_KELVIN, EXPOSURE, LAMP, MATERIALS, SEA, SURFACES, globeNits, glowColour, heldEv100, lampColour, materialFor, protectedEv100, surfaceFor };
