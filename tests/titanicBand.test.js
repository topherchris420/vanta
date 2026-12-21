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

test("holding to give the letter takes 0.89 s in reach", () => {
  let progress = 0;
  for (let i = 0; i < 89; i += 1) progress = band.giveProgress(progress, { held: true, near: true, dt: 0.01 });
  near(progress, 1, 1e-6, "after 0.89 s");
  assert.equal(band.giveProgress(0.99, { held: true, near: true, dt: 0.1 }), 1);
});

test("letting go, or walking away, lets the hold fall back", () => {
  near(band.giveProgress(0.5, { held: false, near: true, dt: 0.1 }), 0.5 - 0.132, 1e-9, "released");
  near(band.giveProgress(0.5, { held: true, near: false, dt: 0.1 }), 0.5 - 0.132, 1e-9, "out of reach");
  assert.equal(band.giveProgress(0.05, { held: false, near: false, dt: 1 }), 0);
});

test("John is in reach within 2.24 m on the deck", () => {
  const [x, , z] = band.JOHN.position;
  assert.ok(band.inReach([x + 2.2, z]));
  assert.ok(!band.inReach([x + 2.3, z]));
});

test("the hymn opens on the Godot game's first shot", () => {
  const shot = band.hymnShot(5);
  const u = 5 / 10.67;
  near(shot.position[0], 4.69 + (3.11 - 4.69) * u, 1e-9);
  near(shot.position[1], 1.44 + (1.69 - 1.44) * u, 1e-9);
  near(shot.position[2], -102.16 + (-101.02 + 102.16) * u, 1e-9);
  assert.deepEqual(shot.target.map((v) => Number(v.toFixed(6))), [5.75, Number((1.438 - u * 0.196).toFixed(6)), -103.59]);
  near(shot.fov, 37 + u * 7.95, 1e-9);
  const last = band.hymnShot(70);
  near(last.position[0], -146, 1e-9, "the last shot ends far astern");
});

test("with reduced motion each hymn shot holds still", () => {
  for (const [from, to] of [[0, 10.6], [10.7, 18.1], [18.2, 26.9], [27.1, 41.9], [42.1, 60]]) {
    assert.deepEqual(band.hymnShot(from, { still: true }), band.hymnShot(to, { still: true }));
  }
});

test("the quiet beat holds on John's face, close, as he reads", () => {
  const [x, , z] = band.JOHN.position;
  for (const t of [0, 2, band.SCENE.quiet]) {
    const shot = band.reactionShot(t);
    const d = Math.hypot(shot.position[0] - x, shot.position[2] - z);
    assert.ok(d > 0.8 && d < 1.5, `${d} m from John at ${t} s`);
    near(Math.hypot(shot.target[0] - x, shot.target[2] - z), 0, 0.05, "looks at him");
    assert.ok(shot.target[1] > 1.5 && shot.target[1] < 1.8, "at his face");
  }
  // Given where his head is, it looks there.
  const aimed = band.reactionShot(2, { face: [5.6, 1.66, -103.5] });
  near(aimed.target[0], 5.6, 1e-9);
  near(aimed.target[2], -103.5, 1e-9);
  assert.ok(Math.abs(aimed.target[1] - 1.66) < 0.08);
  // In front of him: the side he faces.
  const front = [-Math.sin(band.JOHN.yaw), -Math.cos(band.JOHN.yaw)];
  const shot = band.reactionShot(0);
  assert.ok((shot.position[0] - x) * front[0] + (shot.position[2] - z) * front[1] > 0.5);
});

test("the hymn's entrances follow score_hymn: the lead-in, the lower strings, the central lift", () => {
  const at0 = band.hymnParts(0);
  assert.equal(at0.length, 6);
  assert.equal(at0[0].clip, "play");
  assert.equal(at0[2].clip, "idle");
  assert.equal(at0[1].clip, "idle", "the second violin comes in at 1.76 s");
  assert.equal(at0[2].speed, 0.84);
  near(at0[0].speed, 0.553 + 0.059 * Math.sin(0), 1e-12);
  const at30 = band.hymnParts(30);
  assert.ok(at30.every((part) => part.clip === "play"), "all play at 30 s");
  near(at30[3].speed, 0.553 + 0.059 * Math.sin(30 * 0.38 + 3 * 0.18), 1e-12);
  const at50 = band.hymnParts(50);
  assert.equal(at50[2].clip, "idle", "the lead violin rests from 42.1 s");
  assert.equal(at50[0].clip, "play");
  assert.ok(band.hymnParts(59).every((part) => part.clip === "idle"), "all rest from 58.38 s");
});

test("the brief flies in over the sea to the port boat deck (brief_shot)", () => {
  const start = band.briefShot(0);
  assert.deepEqual(start.position, [-131, 10.2, -163]);
  assert.deepEqual(start.target, [11, 2.3, -76]);
  assert.equal(start.fov, 47);
  const end = band.briefShot(12.5);
  near(end.position[0], -23, 1e-9);
  near(end.position[1], 11.8, 1e-9);
  near(end.position[2], -25, 1e-9);
  assert.equal(end.fov, 57);
  assert.deepEqual(band.briefShot(20), end);
});
