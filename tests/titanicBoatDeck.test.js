const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const astronomy = require("../lib/titanic/astronomy");
const { buildSky, CATALOGUE } = require("../lib/titanic/sky");
const photometry = require("../lib/titanic/photometry");
const film = require("../lib/obscura/film");
const { buildWalkGrid, isBlocked, nearestOpen, walk } = require("../lib/titanic/walk");
const { makeSurface, TILE_METRES } = require("../lib/titanic/textures");
const { SKY } = require("../lib/obscura/shaders/sky");

const DEG = Math.PI / 180;
const ROOT = path.join(__dirname, "..");

const azimuthAltitude = (direction) => {
  const { north, east } = astronomy.compass();
  const az = (Math.atan2(astronomy.dot(direction, east), astronomy.dot(direction, north)) / DEG + 360) % 360;
  return [az, Math.asin(direction[1]) / DEG];
};

test("11:40 p.m. ship's time at 49°57'W is about 3 a.m. Greenwich, with Virgo on the meridian", () => {
  const { universalTime, localSiderealDegrees } = astronomy.nightSky();
  assert.equal(universalTime.toISOString().slice(0, 13), "1912-04-15T02");
  // Spica (RA 13 h 25 m) is close to the meridian.
  assert.ok(Math.abs(localSiderealDegrees - 201.3) < 6, `local sidereal time ${localSiderealDegrees}`);
});

test("the compass follows the ship's heading of 266 degrees: the bow points west, the starboard side north", () => {
  const { north, east } = astronomy.compass();
  assert.ok(north[0] > 0.99, "north is to starboard (+x)");
  assert.ok(east[2] > 0.99, "east is astern (+z)");
  const bow = [0, 0, -1];
  const [az] = azimuthAltitude(bow);
  assert.ok(Math.abs(az - 266) < 1e-6);
});

test("the pole star stands at the ship's latitude above the northern horizon", () => {
  const { localSiderealDegrees } = astronomy.nightSky();
  const [az, alt] = azimuthAltitude(astronomy.equatorialToWorld(37.954, 89.264, localSiderealDegrees));
  assert.ok(Math.abs(alt - astronomy.SHIP.latitude) < 1.2, `Polaris at ${alt}°`);
  assert.ok(az < 3 || az > 357, `Polaris at azimuth ${az}°`);
});

test("Arcturus is high in the south-east and Sirius has set", () => {
  const { localSiderealDegrees } = astronomy.nightSky();
  const [az, alt] = azimuthAltitude(astronomy.equatorialToWorld(213.915, 19.182, localSiderealDegrees));
  assert.ok(az > 120 && az < 170 && alt > 50, `Arcturus at ${az}°, ${alt}°`);
  const [, sirius] = azimuthAltitude(astronomy.equatorialToWorld(101.287, -16.716, localSiderealDegrees));
  assert.ok(sirius < 0);
});

test("starlight and skylight have their measured sizes", () => {
  assert.ok(Math.abs(astronomy.starIlluminance(0) - 2.54e-6) < 1e-12);
  assert.ok(Math.abs(astronomy.starIlluminance(5) / astronomy.starIlluminance(0) - 0.01) < 1e-12, "five magnitudes is a hundredfold");
  assert.ok(astronomy.ZENITH_NITS > 1.5e-4 && astronomy.ZENITH_NITS < 3e-4, "a natural dark sky is about 2e-4 nits");
  assert.ok(astronomy.vanRhijn(0) > 4 && astronomy.vanRhijn(Math.PI / 2) === 1);
  assert.ok(astronomy.airMass(Math.PI / 2) > 0.99 && astronomy.airMass(Math.PI / 2) < 1.01);
  assert.ok(astronomy.airMass(0) > 30);
});

test("the sea's horizon dips about seven minutes of arc below level from the boat deck", () => {
  const dip = astronomy.horizonDip() / DEG * 60;
  assert.ok(dip > 6.5 && dip < 8.5, `dip ${dip}'`);
});

test("water reflects 2% at normal incidence and nearly everything at grazing", () => {
  assert.ok(Math.abs(astronomy.fresnelWater(1) - 0.0204) < 0.001);
  assert.ok(astronomy.fresnelWater(0.01) > 0.9);
});

test("black bodies have unit luminance and run from red to blue", () => {
  for (const kelvin of [2400, 5800, 12000]) {
    const [r, g, b] = astronomy.blackbody(kelvin);
    assert.ok(Math.abs(0.2126 * r + 0.7152 * g + 0.0722 * b - 1) < 1e-9);
  }
  const lamp = astronomy.blackbody(2400);
  const hot = astronomy.blackbody(12000);
  assert.ok(lamp[0] > lamp[2] * 5, "a 2400 K lamp is warm");
  assert.ok(hot[2] > hot[0], "a hot star is blue");
  const sun = astronomy.blackbody(6500);
  assert.ok(Math.max(...sun) / Math.min(...sun) < 1.12, "6500 K is close to white");
});

test("the sky shader defines what the engine calls and carries the night's numbers", () => {
  const sky = buildSky();
  assert.match(sky, /fn skyRadiance\(direction: vec3f, footprint: f32, level: f32\) -> vec3f/);
  assert.match(sky, new RegExp(`array<vec3f, ${CATALOGUE.length}>`));
  assert.doesNotMatch(sky, /NaN|Infinity|undefined/);
  // Every float literal is a WGSL float.
  for (const [, value] of sky.matchAll(/vec3f\(([^)]*)\)/g)) {
    for (const part of value.split(",").map((s) => s.trim())) if (/^-?\d/.test(part)) assert.match(part, /[.e]/, part);
  }
});

test("Obscura swaps its sky only in the programs that draw it", async () => {
  const { withSkyProgram } = await import("../lib/obscura/index.js").catch(() => ({}));
  // The engine module needs a browser; check the substitution it performs.
  const lighting = require("../lib/obscura/shaders/lighting");
  assert.ok(lighting.code.includes(SKY));
  const sky = buildSky();
  const replaced = lighting.code.replace(SKY, () => sky);
  assert.ok(!replaced.includes(SKY) && replaced.includes("SKY_GALACTIC_POLE"));
  if (withSkyProgram) assert.equal(withSkyProgram(lighting, null), lighting);
});

test("lamps are 16 candela at 2400 K and reach to a fiftieth of a lux", () => {
  const colour = photometry.lampColour();
  const luminous = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
  assert.ok(Math.abs(luminous - 16) < 1e-9);
  assert.ok(Math.abs(photometry.LAMP.candela / photometry.LAMP.range ** 2 - 0.02) < 1e-9);
});

test("the camera's white balance turns its own white point neutral and keeps the lamps warm", () => {
  const m = film.whiteBalance({ kelvin: photometry.CAMERA_WHITE_KELVIN, adaptation: 1 });
  const apply = ([r, g, b]) => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
  apply(astronomy.blackbody(photometry.CAMERA_WHITE_KELVIN)).forEach((c) => assert.ok(Math.abs(c - 1) < 0.02, `${c}`));
  const lamp = apply(astronomy.blackbody(photometry.LAMP.kelvin));
  assert.ok(lamp[0] > lamp[2], "a 2400 K lamp still reads warm");
});

test("every palette colour of the set has a material, and only light sources glow", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "public/titanic/deck.json"), "utf8"));
  for (const name of Object.keys(deck.palette)) {
    assert.ok(name in photometry.MATERIALS, `${name} has a material`);
    const material = photometry.MATERIALS[name];
    assert.ok(material.roughness > 0 && material.roughness <= 1);
    if (material.nits) {
      assert.equal(material.kind, "glow");
      assert.ok(material.kelvin >= 2000 && material.kelvin <= 3500, `${name} glows like a filament lamp`);
    }
  }
  assert.ok(photometry.MATERIALS.flame.nits > 20 * photometry.MATERIALS.cabin.nits, "a lamp globe outshines a window");
});

test("the eye opens far enough at night to see stars, and no further", () => {
  assert.equal(photometry.heldEv100(-12), photometry.EXPOSURE.min);
  assert.equal(photometry.heldEv100(12), photometry.EXPOSURE.max);
  assert.ok(photometry.heldEv100(3) < 3);
});

test("walls block a walker, and walking slides along them", () => {
  // A wall along z from x = 2 to 2.1, a metre high, two metres long.
  const positions = new Float32Array([2, 0, -1, 2, 1, -1, 2, 0, 1, 2, 1, -1, 2, 1, 1, 2, 0, 1]);
  const grid = buildWalkGrid([{ positions, indices: null }], { minX: 0, maxX: 4, minZ: -3, maxZ: 3 });
  assert.ok(isBlocked(grid, 2, 0));
  assert.ok(isBlocked(grid, 1.8, 0), "the wall is grown by a body's radius");
  assert.ok(!isBlocked(grid, 1.5, 0));
  const [x, z] = walk(grid, [1.5, 0], [1, 0.6]);
  assert.ok(x < 1.75, `stopped at the wall (${x})`);
  assert.ok(z > 0.5, "slid along it");
  assert.ok(isBlocked(grid, 10, 0), "outside the deck is blocked");
  assert.deepEqual(nearestOpen(grid, [1.5, 0]), [1.5, 0]);
  const moved = nearestOpen(grid, [2, 0]);
  assert.ok(moved && !isBlocked(grid, ...moved));
});

test("a floor and a ceiling do not block", () => {
  const floor = new Float32Array([0, 0, 0, 4, 0, 0, 0, 0, 4]);
  const ceiling = new Float32Array([0, 2.4, 0, 4, 2.4, 0, 0, 2.4, 4]);
  const grid = buildWalkGrid([{ positions: floor, indices: null }, { positions: ceiling, indices: null }], { minX: 0, maxX: 4, minZ: 0, maxZ: 4 });
  assert.equal(grid.blocked.reduce((a, b) => a + b, 0), 0);
});

test("surface tiles are deterministic, the right size, and their normals are unit length", () => {
  for (const kind of ["deck", "paint", "steel", "wood", "metal", "cloth"]) {
    const a = makeSurface(kind, 64);
    const b = makeSurface(kind, 64);
    assert.deepEqual(a.detail, b.detail, `${kind} repeats`);
    assert.equal(a.detail.length, a.width * a.depth * 4);
    assert.deepEqual(a.metres, TILE_METRES[kind]);
    for (let i = 0; i < a.normal.length; i += 4 * 97) {
      const n = [0, 1, 2].map((c) => a.normal[i + c] / 127.5 - 1);
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 0.03, `${kind} normal ${n}`);
      assert.ok(n[2] > 0, "normals face out");
    }
  }
  assert.equal(makeSurface("glow"), null);
});

test("the deck's planks are dark only in their seams", () => {
  const deck = makeSurface("deck", 256);
  let dark = 0;
  for (let i = 0; i < deck.detail.length; i += 4) if (deck.detail[i] < 60) dark += 1;
  const share = dark / (deck.width * deck.depth);
  assert.ok(share > 0.02 && share < 0.15, `pitch covers ${share}`);
});

test("the boat deck ships the set and its deck plan beside the page", () => {
  for (const file of ["olympic.glb", "deck.json"]) {
    const shipped = fs.readFileSync(path.join(ROOT, "public/titanic", file));
    const source = fs.readFileSync(path.join(ROOT, "games/folio/game/geo", file));
    assert.ok(shipped.equals(source), `${file} matches the game's set`);
  }
});

test("the eye keeps lit surfaces from burning out", () => {
  const { EXPOSURE, heldEv100, protectedEv100 } = photometry;
  // Nothing bright metered: the meter alone, within the eye's range.
  assert.equal(heldEv100(-3, null), EXPOSURE.min);
  assert.ok(Number.isFinite(heldEv100(Number.NaN, null)));
  // A wall at 20 nits: the exposure closes until it is at most 0.6 of full scale.
  const ev = heldEv100(0, 20);
  assert.ok(20 / (1.2 * 2 ** ev) <= 0.6 + 1e-9, `20 nits at EV ${ev}`);
  assert.ok(Math.abs(ev - protectedEv100(20)) < 1e-9);
  // Never past the eye's limit.
  assert.equal(heldEv100(0, 1e9), EXPOSURE.max);
  // A dim highlight does not open the exposure beyond what the meter says.
  assert.equal(heldEv100(3, 0.01), 3 + EXPOSURE.bias);
});

test("globes and lit windows shine in the colour of the lamps behind them", () => {
  const colour = photometry.glowColour();
  const lamp = astronomy.blackbody(photometry.LAMP.kelvin);
  colour.forEach((c, i) => assert.ok(Math.abs(c - lamp[i]) < 1e-9, `channel ${i}`));
  const luminance = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
  assert.ok(Math.abs(luminance - 1) < 1e-6, "unit luminance: the nits are the material's");
});

test("surfaces: rounded edges by kind, light wear on a new ship", () => {
  const { surfaceFor } = photometry;
  assert.deepEqual(surfaceFor("teak"), { bevel: 0.015, wear: 0 });
  assert.deepEqual(surfaceFor("varnish"), { bevel: 0.01, wear: 0 });
  assert.deepEqual(surfaceFor("iron"), { bevel: 0.003, wear: 0.2 });
  assert.deepEqual(surfaceFor("ivory"), { bevel: 0.004, wear: 0.03 });
  assert.deepEqual(surfaceFor("brass"), { bevel: 0.0015, wear: 0 });
  assert.deepEqual(surfaceFor("glass"), { bevel: 0, wear: 0 });
  assert.deepEqual(surfaceFor("no such material"), surfaceFor("paint"));
});

test("backlit close-ups open up", () => {
  const { EXPOSURE, heldEv100 } = photometry;
  assert.equal(EXPOSURE.backlight, 0.5);
  // A face against lamps: open half a stop on what the camera would set,
  // the lamps' protection included, as a camera's backlight compensation
  // does.
  assert.equal(heldEv100(1, 50, { backlit: true }), heldEv100(1, 50) - 0.5);
  assert.equal(heldEv100(1, null, { backlit: true }), heldEv100(1, null) - 0.5);
  assert.equal(heldEv100(-2, null, { backlit: true }), EXPOSURE.min);
  // Not backlit: unchanged.
  assert.equal(heldEv100(1, 50, { backlit: false }), heldEv100(1, 50));
  const game = fs.readFileSync(require.resolve("../lib/titanic/game.js"), "utf8");
  assert.match(game, /heldEv100\(metered, reading\?\.highlight \?\? null, \{ backlit: backlit\(\) \}\)/);
  assert.match(game, /bridgeFor\(obscura\.defaultBridge, \{\n\s+backlit: \(\) => \(isRun \? crossing\.phase : story\.phase\) === "quiet",/);
});

test("the run's props are kept apart from the static set, each at its own pivot", () => {
  const ship = fs.readFileSync(require.resolve("../lib/titanic/ship.js"), "utf8");
  // Wheel, gauge, gate, the falls' line, the loose trunk and the folio stand
  // move in the run, so they are not baked into the static set or the walk.
  assert.match(ship, /export const PROPS = \["Wheel", "Manometer", "Gate", "Line", "LooseTrunk", "Stand"\];/);
  assert.match(ship, /const LATER = new Set\(\["PersonalEffects", "Trunks", "Tender"\]\);/);
  assert.match(ship, /return \{ ship, lamps, sea, walkGrid, deck, materials, props \};/);
  // Every prop sits at the GLB's origin, so its pivot is the origin.
  const glb = fs.readFileSync(path.join(ROOT, "public/titanic/olympic.glb"));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  for (const name of ["Wheel", "Manometer", "Gate", "Line", "LooseTrunk", "Stand"]) {
    const node = json.nodes.find((n) => n.name === name);
    assert.ok(node, name);
    assert.equal(node.translation ?? null, null, name);
    assert.equal(node.rotation ?? null, null, name);
  }
});

test("the ship survey takes the camera, the light and the sound while it is open", () => {
  const game = fs.readFileSync(require.resolve("../lib/titanic/game.js"), "utf8");
  assert.match(game, /import surveyLib from "\.\/survey";/);
  // The crossing waits while the survey is open, and does not begin under it.
  assert.match(game, /if \(surveying\) surveyFrame\(dt\);\n    else if \(isRun\) runFrame\(dt\);/);
  assert.match(game, /if \(isRun && !begun && !surveying\) api\.begin\(\);/);
  // survey.gd's study key, through Obscura's sun.
  assert.match(game, /const \[x, y, z\] = \[-0\.73, 0\.81, 0\.58\];/);
  assert.match(game, /color: \[0\.782, 0\.729, 0\.69\]/);
  assert.match(game, /sun: \(\) => \(study\(\) \? STUDY_KEY :/);
  assert.match(game, /study: \(\) => Boolean\(surveying\),/);
  // Its own mix, and the page's switch between the survey and the logbook.
  assert.match(game, /mixer\.enter\("survey"\);/);
  assert.match(game, /survey: \{\n      open\(\) \{/);
  assert.match(game, /if \(surveying\) \{\n        const stop = surveyLib\.STOPS\[surveying\.index\];\n        return \{ phase: "survey"/);
});

test("the run is played on Obscura from the crossing, the crowd and the props", () => {
  const game = fs.readFileSync(require.resolve("../lib/titanic/game.js"), "utf8");
  // The story and its rules, the people, the moving set.
  assert.match(game, /import crossingLib from "\.\/crossing";/);
  assert.match(game, /import runLib from "\.\/run";/);
  assert.match(game, /import crowdLib from "\.\/crowd";/);
  assert.match(game, /import propsLib from "\.\/props";/);
  assert.match(game, /forceWebgl = false, mode = "walk", passage = "clock" \} = \{\}\)/);
  // The lamps and the glows burn at the run's level: dipping, failing in the blackout.
  assert.match(game, /color: candela\.map\(\(channel\) => channel \* level\)/);
  assert.match(game, /emissive: \(material\) => \(material\.userData\?\.nits \?\? 0\) \* lamps\(\)/);
  // People shadow the lamps; the steam is lit motes.
  assert.match(game, /capsules: \(\) => capsules\(\)/);
  assert.match(game, /particles: \(\) => particles\(\)/);
  // The sky at 02:03 in the run.
  assert.match(game, /time: state\.time \+ \(isRun \? SKY_OFFSET : 0\)/);
  // Nothing is drawn behind the lab and the lost card.
  assert.match(game, /const hidden = isRun && !surveying && \(crossing\.phase === "return" \|\| crossing\.phase === "lost"\);/);
  // The camera on the player: shake, bob, roll and fov, calm with reduced motion.
  assert.match(game, /cameraOffsets\(crossing\.run, \{ calm: stillShots\(\) \}\)/);
});
