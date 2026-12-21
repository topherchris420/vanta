// The cloth people wear. Their coats and dresses are painted at about two
// millimetres a texel (scripts/dressCast.py); close to, a wool twill's own
// threads carry the light, so its normal map repeats over the painting at
// the size of real thread. Pure, so it is checked in node;
// lib/titanic/game.js makes the maps.

const { TILE_METRES } = require("./textures");

// The painting is cut into pieces laid side by side, and the smallest mips
// would mix a coat with the shirt beside it: pale seams at a distance. Four
// levels stop at 128 pixels, before that shows.
const CLOTH_MIPS = 4;
// The nap: short fibres stand off the cloth and catch light at its edges.
const NAP = { sheen: 0.35, sheenRoughness: 0.65, colour: 0.22 };

// How often the weave repeats over a painting that covers `metres` of cloth.
const wovenRepeat = (metres) => Math.round(metres / TILE_METRES.wool[0]);

// Dress one material: `weave` is the twill's normal map, copied for how
// often it repeats. Only cloth (userData.weave, metres) is touched, once.
function tailor(material, weave) {
  const metres = material.userData?.weave;
  if (!metres || !material.map || material.normalMap) return;
  material.map.userData.mips = CLOTH_MIPS;
  const map = weave.clone();
  const repeat = wovenRepeat(metres);
  map.repeat.set(repeat, repeat);
  map.needsUpdate = true;
  material.normalMap = map;
  material.normalScale.set(0.7, 0.7);
  material.sheen = NAP.sheen;
  material.sheenRoughness = NAP.sheenRoughness;
  material.sheenColor = { r: NAP.colour, g: NAP.colour, b: NAP.colour };
  material.needsUpdate = true;
}

module.exports = { CLOTH_MIPS, tailor, wovenRepeat };
