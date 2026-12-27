const assert = require("node:assert/strict");
const test = require("node:test");
const { BoxGeometry, MeshStandardMaterial, Texture, SRGBColorSpace, RepeatWrapping } = require("three");
const { TIERS } = require("../lib/studio/quality");

async function terrace(tier) {
  const { buildNorthTerrace } = await import("../lib/studio/scene/terrace.js");
  const stone = new MeshStandardMaterial({ map: new Texture() });
  let material, geometry;
  const kit = {
    slab(grit, ...bounds) {
      material = grit;
      geometry = new BoxGeometry(...bounds.map(([a, b]) => b - a));
      return geometry.translate(...bounds.map(([a, b]) => (b + a) / 2));
    },
  };
  let seed = 281;
  const grain = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  buildNorthTerrace(kit, stone, tier, grain);
  assert.equal(stone.roughnessMap, null, "other stone surfaces retain their own finish");
  return { material, geometry };
}

test("only the upper face of the north slab crosses the paired tire tracks", async () => {
  const { material, geometry } = await terrace(TIERS.high);
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    if (normal.getY(i) < .99) {
      assert.ok(uv.getY(i) < .31, "no marks on the sides");
      continue;
    }
    assert.ok(Math.abs(position.getY(i) + .03) < 1e-6);
    assert.ok(Math.abs(uv.getX(i) * 3.2 - position.getX(i)) < 1e-6);
    assert.ok(Math.abs(uv.getY(i) * 3.2 + 9.4 + position.getZ(i)) < 1e-6);
  }
  assert.equal(material.map.colorSpace, SRGBColorSpace);
  assert.equal(material.aoMap, material.roughnessMap);
  for (const texture of [material.map, material.normalMap, material.roughnessMap]) {
    assert.equal(texture.wrapS, RepeatWrapping);
    assert.ok(texture.generateMipmaps);
  }
});

test("grit and the edges of the tread stay fixed on re-entry", async () => {
  const a = await terrace(TIERS.low);
  const b = await terrace(TIERS.low);
  for (const key of ["map", "normalMap", "roughnessMap"]) {
    assert.deepEqual(a.material[key].image.data, b.material[key].image.data);
  }
});

test("both ruts darken, smooth and indent the same grit at every tier", async () => {
  for (const tier of Object.values(TIERS)) {
    const { material: { map, normalMap, roughnessMap } } = await terrace(tier);
    const { width: size, data: finish } = roughnessMap.image;
    const color = map.image.data, normal = normalMap.image.data;
    // Inspect the middle of each tire and the untouched strip between.
    for (const [distance, tire] of [[1.41, true], [1.96, false], [2.51, true]]) {
      let shade = 0, roughness = 0, slope = 0, lugs = 0;
      for (let x = 0; x < size; x++) {
        const i = 4 * (Math.floor(distance / 3.2 * size) * size + x);
        shade += color[i];
        roughness += finish[i + 1];
        slope += Math.abs(normal[i] - 127.5) + Math.abs(normal[i + 1] - 127.5);
        if (finish[i] < 216) lugs++;
        const length = Math.hypot(normal[i] - 127.5, normal[i + 1] - 127.5, normal[i + 2] - 127.5);
        assert.ok(Math.abs(length - 127.5) < .9 && normal[i + 2] > 127);
      }
      assert.equal(shade / size < 205, tire);
      assert.equal(roughness / size < 202, tire);
      assert.equal(slope / size > 11, tire);
      assert.equal(lugs > size / 12, tire);
    }
  }
});
