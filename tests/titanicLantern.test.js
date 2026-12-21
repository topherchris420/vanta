const test = require("node:test");
const assert = require("node:assert/strict");
const { BAND, SCENE, hymnShot, reactionShot } = require("../lib/titanic/band");
const { LANTERN, LINE, bandLantern, lineAt } = require("../lib/titanic/lantern");
const { LAMP, MATERIALS, globeNits, materialFor } = require("../lib/titanic/photometry");
const deck = require("../public/titanic/deck.json");

const DEG = Math.PI / 180;
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((v) => v / Math.hypot(...a));

// The musicians' heads: two sit to the cello, the rest stand.
const heads = BAND.map((seat) => ({
  role: seat.role,
  at: [seat.position[0], seat.role.startsWith("cello") ? 1.25 : 1.64, seat.position[2]],
  front: [-Math.sin(seat.yaw), 0, -Math.cos(seat.yaw)],
}));

const triangles = ({ positions, indices }) => {
  const at = (i) => Array.from(positions.slice(i * 3, i * 3 + 3));
  const list = [];
  for (let t = 0; t < indices.length; t += 3) list.push([at(indices[t]), at(indices[t + 1]), at(indices[t + 2])]);
  return list;
};
// Whether the segment from `from` to `to` meets a triangle (Möller-Trumbore).
const meets = (from, to, [a, b, c]) => {
  const d = sub(to, from), e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return false;
  const s = sub(from, a), u = dot(s, p) / det, q = cross(s, e1), v = dot(d, q) / det, t = dot(e2, q) / det;
  return u >= 0 && v >= 0 && u + v <= 1 && t > 1e-6 && t < 1;
};

test("the lantern is in front of every musician, above the face as a key light is", () => {
  for (const { role, at, front } of heads) {
    const to = sub(LANTERN.position, at);
    const flat = Math.hypot(to[0], to[2]);
    const off = Math.acos((to[0] * front[0] + to[2] * front[2]) / flat) / DEG;
    const up = Math.atan2(to[1], flat) / DEG;
    assert.ok(off < 50, `${role}: ${off.toFixed(0)} degrees off the way they face`);
    assert.ok(up > 8 && up < 35, `${role}: ${up.toFixed(0)} degrees up`);
  }
});

test("on John's face it outshines the wall lamps, which still rim him from behind", () => {
  const { at, front } = heads[0];
  const lux = (position, candela, normal) => {
    const to = sub(position, at);
    const d = Math.hypot(...to);
    return (candela * (normal ? Math.max(0, dot(to, normal) / d) : 1)) / (d * d);
  };
  const wall = (normal) => deck.lamps.reduce((sum, lamp) => sum + lux(lamp.slice(0, 3), LAMP.candela, normal), 0);
  const key = lux(LANTERN.position, LANTERN.candela, front);
  assert.ok(key > 4 * wall(front), `${key.toFixed(2)} lux against ${wall(front).toFixed(2)} on the face`);
  const rim = wall(front.map((v) => -v));
  // Under an even match the backs still read as the brighter side, as they
  // should with the ship's lights behind them; far over it the night goes.
  assert.ok(key / rim > 0.6 && key / rim < 1.5, `key to rim ${(key / rim).toFixed(2)}`);
});

test("it is a cluster of the ship's own bulbs, with their colour", () => {
  assert.equal(LANTERN.candela, LANTERN.bulbs * LAMP.candela);
  assert.equal(MATERIALS.bulb.kelvin, LAMP.kelvin);
  assert.ok(MATERIALS.bulb.glass, "the glass does not shadow its own filament");
  assert.equal(MATERIALS.bulb.nits, globeNits(LAMP.candela, LANTERN.bulbRadius));
});

test("it stays out of the hymn's shots of the band and clear of every lens", () => {
  const aspect = 1280 / 576;
  const placed = (shot) => {
    const forward = unit(sub(shot.target, shot.position));
    const right = unit(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const to = sub(LANTERN.position, shot.position);
    const z = dot(to, forward), tan = Math.tan((shot.fov * DEG) / 2);
    return { inFrame: z > 0 && Math.abs(dot(to, right)) < z * tan * aspect && Math.abs(dot(to, up)) < z * tan, distance: Math.hypot(...to) };
  };
  // The first two are close on the players; the third pulls back over them.
  for (let t = 0; t < 18.1; t += 0.25) assert.ok(!placed(hymnShot(t)).inFrame, `in shot at ${t} s`);
  for (let t = 0; t < SCENE.hymn; t += 0.25) assert.ok(placed(hymnShot(t)).distance > 1, `by the lens at ${t} s`);
  for (let t = 0; t <= SCENE.quiet; t += 0.25) assert.ok(!placed(reactionShot(t)).inFrame);
});

test("it hangs on its line, between the davit and the deckhouse, clear of a tall hat", () => {
  assert.deepEqual(lineAt(0).map((v) => +v.toFixed(6)), LINE.from);
  assert.deepEqual(lineAt(1).map((v) => +v.toFixed(6)), LINE.to);
  const hook = lineAt(LINE.hung);
  assert.ok(Math.hypot(hook[0] - LANTERN.position[0], hook[2] - LANTERN.position[2]) < 1e-6);
  assert.ok(hook[1] > LANTERN.position[1]);
  for (const part of bandLantern()) {
    for (let i = 1; i < part.positions.length; i += 3) assert.ok(part.positions[i] > 2.2, `${part.material} at ${part.positions[i]} m`);
  }
});

test("its parts are closed-form, finite, and face outward", () => {
  const parts = bandLantern();
  for (const name of ["rope", "iron", "china", "bulb"]) assert.ok(parts.some((part) => part.material === name), name);
  let count = 0;
  for (const part of parts) {
    assert.notEqual(materialFor(part.material), materialFor("no such material"), part.material);
    assert.ok(part.positions.every(Number.isFinite) && part.normals.every(Number.isFinite));
    assert.equal(part.positions.length, part.normals.length);
    count += part.indices.length / 3;
    for (let t = 0; t < part.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => Array.from(part.positions.slice(part.indices[t + k] * 3, part.indices[t + k] * 3 + 3)));
      const face = cross(sub(b, a), sub(c, a));
      if (Math.hypot(...face) < 1e-10) continue;
      const mean = [0, 1, 2].map((axis) => [0, 1, 2].reduce((sum, k) => sum + part.normals[part.indices[t + k] * 3 + axis], 0));
      assert.ok(dot(face, mean) > 0, `${part.material} triangle ${t / 3} is wound against its normals`);
    }
  }
  assert.ok(count < 6000, `${count} triangles`);
});

test("its hood shades the sky and lets the light reach every face", () => {
  const solid = bandLantern().filter((part) => !materialFor(part.material).glass).flatMap(triangles);
  const blocked = (to) => solid.some((triangle) => meets(LANTERN.position, to, triangle));
  for (const { role, at } of heads) assert.ok(!blocked(at), role);
  const [x, y, z] = LANTERN.position;
  for (let a = 0; a < 12; a += 1) assert.ok(blocked([x + 3 * Math.cos(a / 2), y + 3, z + 3 * Math.sin(a / 2)]), "light over the hood");
});
