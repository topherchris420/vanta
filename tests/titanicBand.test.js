const assert = require("node:assert/strict");
const test = require("node:test");

const band = require("../lib/titanic/band");

const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

test("six musicians, as the Godot game seats them", () => {
  assert.equal(band.BAND.length, 6);
  assert.deepEqual(band.BAND.map((m) => m.role), ["violin_scarf", "violin", "violin_lead", "cello", "cello_young", "bass"]);
});

test("John stands where the Godot game puts him, turned as it turns him", () => {
  const [x, y, z] = band.JOHN.position;
  near(x, 5.72, 1e-9, "x");
  near(y, 0.014, 1e-9, "y");
  near(z, -103.54, 1e-9, "z");
  near(band.JOHN.yaw, (144 * Math.PI) / 180, 1e-9, "yaw");
  assert.equal(band.JOHN.role, "violin_scarf");
});

test("the band stands together, within four metres of John", () => {
  for (const musician of band.BAND) {
    const d = Math.hypot(musician.position[0] - band.JOHN.position[0], musician.position[2] - band.JOHN.position[2]);
    assert.ok(d < 4, `${musician.role} is ${d} m from John`);
  }
});

test("a musician who fails to load is left out and the others play", async () => {
  const loaded = [];
  const result = await band.loadBand({
    load: async (role) => {
      if (role === "cello") throw new Error("no cello");
      return { scene: { role, position: { set() {} }, rotation: { set() {} } }, animations: [{ name: "play" }, { name: "idle" }] };
    },
    mixerFor: (root, clips) => {
      loaded.push(root.role);
      return { mixer: { update() {} }, actions: Object.fromEntries(clips.map((clip) => [clip.name, { clip }])) };
    },
  });
  assert.equal(result.musicians.length, 5);
  assert.ok(!result.musicians.some((m) => m.role === "cello"));
  assert.deepEqual(Object.keys(result.musicians[0].actions).sort(), ["idle", "play"]);
  assert.equal(loaded.length, 5);
});

test("each musician keeps their own tempo and place in the tune, the same every visit", () => {
  const a = band.BAND.map((_, i) => band.playing(i));
  const b = band.BAND.map((_, i) => band.playing(i));
  assert.deepEqual(a, b);
  for (const { speed, phase } of a) {
    assert.ok(speed >= 0.894 && speed <= 1.091, `${speed}`);
    assert.ok(phase >= 0 && phase < 1, `${phase}`);
  }
  assert.ok(new Set(a.map((p) => p.phase)).size > 1);
});
