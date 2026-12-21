const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { TILE_METRES, makeSurface } = require("../lib/titanic/textures.js");
const { CLOTH_MIPS, tailor, wovenRepeat } = require("../lib/titanic/tailor.js");

test("wool is a 2/2 twill: its ribs climb one thread for each thread across", () => {
  const { normal, width, depth, metres } = makeSurface("wool", 256);
  assert.deepEqual(metres, TILE_METRES.wool);
  const at = (x, y, c) => normal[(((y + depth) % depth) * width + ((x + width) % width)) * 4 + c];
  // The same slope one thread across and one up; a different one straight across.
  const thread = width / 32;
  let along = 0;
  let across = 0;
  for (let y = 0; y < depth; y += 3) {
    for (let x = 0; x < width; x += 3) {
      along += Math.abs(at(x, y, 0) - at(x + thread, y + thread, 0));
      across += Math.abs(at(x, y, 0) - at(x + 2 * thread, y, 0));
    }
  }
  assert.ok(along * 3 < across, `${along} along the rib, ${across} across it`);
  // Wraps without a step, and has relief.
  assert.ok(across > 0);
});

test("a thread of wool is about two thirds of a millimetre whatever the cloth's texture covers", () => {
  for (const metres of [1.2, 1.9]) {
    const thread = metres / wovenRepeat(metres) / 32;
    assert.ok(thread > 0.0005 && thread < 0.0008, `${thread}`);
  }
});

const texture = () => ({ userData: {}, clone() { return { ...this, userData: {}, repeat: { set(x, y) { this.x = x; this.y = y; } } }; } });

test("cloth is woven, soft-edged, and its colours keep to their own pieces when small", () => {
  const cloth = { userData: { weave: 1.5 }, map: texture(), normalScale: { set() {} }, sheen: 0 };
  tailor(cloth, texture());
  assert.equal(cloth.normalMap.repeat.x, wovenRepeat(1.5));
  assert.equal(cloth.map.userData.mips, CLOTH_MIPS);
  assert.ok(cloth.sheen > 0 && cloth.sheen < 1);
  assert.equal(cloth.needsUpdate, true);
});

test("what is not cloth is left alone", () => {
  const skin = { userData: { skin: true }, map: texture() };
  tailor(skin, texture());
  assert.equal(skin.normalMap, undefined);
  assert.equal(skin.map.userData.mips, undefined);
});

test("Obscura stops a texture's mip levels where it asks", () => {
  const { mipLevels } = require("../lib/obscura/resources.js");
  assert.equal(mipLevels({ userData: {} }, 1024, 512), 11);
  assert.equal(mipLevels({ userData: { mips: 4 } }, 1024, 1024), 4);
  assert.equal(mipLevels({ userData: { mips: 4 } }, 4, 4), 3);
  assert.equal(mipLevels({ generateMipmaps: false }, 1024, 1024), 1);
  assert.match(fs.readFileSync(require.resolve("../lib/obscura/resources.js"), "utf8"), /mipLevels\(texture, width, height\)/);
});
