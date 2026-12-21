const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { BAND } = require("../lib/titanic/band");
const crowd = require("../lib/titanic/crowd");

const ROOT = path.join(__dirname, "..");
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);
const DEG = Math.PI / 180;

test("the crowd is the Godot game's", () => {
  assert.equal(crowd.PEOPLE.length, 38);
  const [first] = crowd.PEOPLE;
  assert.equal(first.role, "steward");
  assert.deepEqual(first.position, [1.92, 0.014, -7]);
  near(first.yaw, -32 * DEG, 1e-12, "yaw");
  assert.equal(first.pose, "fear");
  for (const person of crowd.PEOPLE) assert.ok(person.scale >= 0.916 && person.scale <= 1.047, `scale ${person.scale}`);
  assert.equal(crowd.RUNNERS.length, 12);
  assert.deepEqual(crowd.TRUNKS.map((t) => t.rest), [12.94, 33.94, 49.25, 71.91, 89.73]);
  assert.deepEqual(crowd.TRUNKS.map((t) => t.x0), [4.25, 4.57, 5.39, 4.45, 4.42]);
  assert.deepEqual(crowd.TRAPPED.position, [2.87, 0.014, -47.75]);
  near(crowd.TRAPPED.yaw, 157 * DEG, 1e-12, "trapped");
  assert.deepEqual(crowd.GATE_MAN.position, [1.12, 0.014, -68.9]);
  assert.deepEqual(crowd.GUESTS.map((g) => [g.role, g.position[0], g.position[2], g.scale]), [["player", 9.23, -101.36, 0.976], ["concert", 7.66, -105.04, 1.023]]);
  assert.deepEqual(crowd.ROLES, ["traveller", "steward", "lady_pearl", "passenger", "lady", "seaman", "lady_alt", "passenger_alt", "player", "concert"]);
});

// The bodies are new (scripts/dressCast.py); the bones and the clips that
// move them are the Godot game's own.
test("everyone moves on the Godot game's own bones and clips", () => {
  const read = (file) => {
    const raw = fs.readFileSync(file);
    const length = raw.readUInt32LE(12);
    const json = JSON.parse(raw.subarray(20, 20 + length).toString());
    const bytes = (i) => {
      const { bufferView, byteOffset = 0, count, type } = json.accessors[i];
      const start = 28 + length + (json.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
      return raw.subarray(start, start + count * 4 * { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]);
    };
    const [skin] = json.skins;
    return {
      joints: skin.joints.map((j) => json.nodes[j].name),
      rest: bytes(skin.inverseBindMatrices),
      clips: json.animations.map((a) => ({ name: a.name, channels: a.channels, keys: a.samplers.map((s) => Buffer.concat([bytes(s.input), bytes(s.output)])) })),
    };
  };
  for (const role of [...crowd.ROLES, ...BAND.map((seat) => seat.role)]) {
    const [shipped, source] = ["public/titanic/cast", "games/folio/game/geo"].map((dir) => read(path.join(ROOT, dir, `${role}.glb`)));
    assert.deepEqual(shipped.joints, source.joints, role);
    assert.ok(shipped.rest.equals(source.rest), role);
    assert.deepEqual(shipped.clips, source.clips, role);
  }
});

test("runners run aft and loop", () => {
  for (const runner of crowd.RUNNERS) {
    for (const t of [0, 3.3, 10, 47.1, 100]) {
      const at = crowd.runnerAt(runner, t, { saved: true });
      const s = -at.z;
      assert.ok(s <= runner.s0 + 1e-9 && s >= runner.limit - 5 - 1e-9, `${runner.role} s ${s}`);
      near(at.x, runner.x, 0.148, "sways about its line");
      if (s < runner.limit) assert.equal(at.inRange, false);
    }
  }
  // Moving: a second later each runner is further aft or has looped.
  const [first] = crowd.RUNNERS;
  const a = crowd.runnerAt(first, 1, { saved: true });
  const b = crowd.runnerAt(first, 1.1, { saved: true });
  assert.ok(b.z > a.z || -b.z > -a.z + 1, "aft");
  // Around the trapped man they step out by up to 1.86 m.
  const lady = crowd.RUNNERS.find((r) => r.s0 === 52);
  const t = (() => {
    for (let k = 0; k < 4000; k += 1) if (Math.abs(-crowd.runnerAt(lady, k * 0.01, { saved: true }).z - 47.75) < 0.2) return k * 0.01;
    return null;
  })();
  assert.ok(t !== null);
  const aside = crowd.runnerAt(lady, t, { saved: false });
  const through = crowd.runnerAt(lady, t, { saved: true });
  assert.ok(aside.x - through.x > 1.7, `stepped aside ${aside.x - through.x}`);
});

test("a trunk triggers between 1 and 4 m and slides to the rail", () => {
  const [trunk] = crowd.TRUNKS;
  assert.equal(crowd.trunkTrigger(trunk, -(trunk.rest - 2.5)), true);
  assert.equal(crowd.trunkTrigger(trunk, -(trunk.rest - 4.5)), false);
  assert.equal(crowd.trunkTrigger(trunk, -(trunk.rest - 0.5)), false);
  const resting = crowd.trunkPose(trunk, 0);
  near(resting.x, trunk.x0, 1e-12, "x0");
  near(resting.z, -trunk.rest, 1e-12, "rest");
  const landed = crowd.trunkPose(trunk, 2.65);
  near(landed.x, 0.546, 1e-9, "at the rail");
  near(landed.z, -trunk.rest - trunk.clearance, 1e-9, "slid forward");
  assert.ok(crowd.trunkPose(trunk, 2.75).x > 0.546 + 0.05, "rebounds");
  near(crowd.trunkPose(trunk, 10).x, 0.546, 1e-9, "settles");
});

test("the trapped man walks aft once freed", () => {
  assert.deepEqual(crowd.trappedAt(0), { x: 2.87, z: -47.75, inRange: true });
  const later = crowd.trappedAt(2);
  near(later.x, 3.84, 1e-9, "x");
  near(later.z, -47.75 + 4.3, 1e-9, "z");
  assert.equal(crowd.trappedAt(10).inRange, false);
});

test("shove keeps 0.412 m from a person, 0.595 from a musician", () => {
  const [x, z] = crowd.shove([0, 0], [{ x: 0.2, z: 0, gap: 0.412 }]);
  near(Math.hypot(x - 0.2, z), 0.412, 1e-9, "gap");
  assert.deepEqual(crowd.shove([0, 0], [{ x: 1, z: 0, gap: 0.412 }]), [0, 0]);
  const [bx] = crowd.shove([0, 0], [{ x: 0.3, z: 0, gap: 0.595 }]);
  near(bx, 0.3 - 0.595, 1e-9, "band");
});

test("capsules: nearest 64, 8 floats each", () => {
  const people = Array.from({ length: 80 }, (_, i) => ({ x: i, z: 0, scale: 1 }));
  const data = crowd.capsules(people, [10.2, 0]);
  assert.equal(data.length, 64 * 8);
  assert.deepEqual([...data.slice(0, 8)].map((v) => Math.round(v * 1000) / 1000), [10, 0.15, 0, 0.2, 10, 1.55, 0, 0]);
  assert.equal(crowd.capsules([], [0, 0]), null);
});

test("drawn within 45 m, or 79 m in the hymn", () => {
  assert.equal(crowd.drawn([0, -45], [0, 0]), true);
  assert.equal(crowd.drawn([0, -46], [0, 0]), false);
  assert.equal(crowd.drawn([0, -70], [0, 0], { hymn: true }), true);
});

test("loadCrowd without one role", async () => {
  const fake = () => ({ position: { set() {} }, rotation: { set() {} }, scale: { setScalar() {} } });
  const loaded = [];
  const { people } = await crowd.loadCrowd({
    load: async (role) => {
      loaded.push(role);
      if (role === "lady") throw new Error("404");
      return { scene: { role }, animations: [{ name: "fear" }, { name: "run" }] };
    },
    clone: (scene) => ({ ...fake(), role: scene.role }),
    mixerFor: (root, clips) => ({ mixer: { update() {} }, actions: Object.fromEntries(clips.map((c) => [c.name, { clip: c }])) }),
  });
  assert.deepEqual(loaded.sort(), [...crowd.ROLES].sort(), "each role loads once");
  const all = crowd.PEOPLE.length + crowd.RUNNERS.length + 1 + 1 + crowd.GUESTS.length;
  const ladies = [...crowd.PEOPLE, ...crowd.RUNNERS].filter((p) => p.role === "lady").length;
  assert.equal(people.length, all - ladies);
  assert.ok(people.every((p) => p.role !== "lady"));
  assert.ok(people.some((p) => p.kind === "trapped") && people.some((p) => p.kind === "gateMan"));
  assert.equal(people.filter((p) => p.kind === "runner").every((p) => p.pose === "run"), true);
});

test("late in the run, runners near the band leave the deck (world.gd: s > 96 and progress > 0.86)", () => {
  const last = crowd.RUNNERS[11];
  let seen = false;
  for (let t = 0; t < 20; t += 0.05) {
    const early = crowd.runnerAt(last, t, { progress: 0.5 });
    const late = crowd.runnerAt(last, t, { progress: 0.9 });
    if (-early.z > 96 && early.inRange) {
      seen = true;
      assert.equal(late.inRange, false, `at t ${t}`);
    }
  }
  assert.ok(seen);
});

test("the crowd's own clock: trunks start sliding as the eye passes, the freed man runs from when he is freed", () => {
  const state = crowd.createCrowd();
  assert.equal(state.t, 0);
  assert.ok(state.trunks.every((start) => start < 0));
  // The first trunk rests at s 12.94: it starts when the eye is 1 to 4 m short of it.
  crowd.advanceCrowd(state, 0.5, { eyeZ: -5, saved: false });
  assert.ok(state.trunks[0] < 0);
  crowd.advanceCrowd(state, 0.5, { eyeZ: -10, saved: false });
  assert.equal(state.trunks[0], 1);
  crowd.advanceCrowd(state, 2, { eyeZ: -10, saved: false });
  let world = crowd.crowdWorld(state, { saved: false, progress: 0.1 });
  assert.equal(world.trunks[0].life, 2);
  assert.equal(world.trunks[1].life, -1);
  assert.equal(world.runners.length, 12);
  assert.deepEqual([world.trapped.x, world.trapped.z, world.trapped.inRange], [2.87, -47.75, true]);
  crowd.advanceCrowd(state, 1, { eyeZ: -45, saved: true });
  crowd.advanceCrowd(state, 2, { eyeZ: -45, saved: true });
  world = crowd.crowdWorld(state, { saved: true, progress: 0.4 });
  const two = crowd.trappedAt(2);
  near(world.trapped.x, two.x, 1e-9);
  near(world.trapped.z, two.z, 1e-9);
  // A fresh crowd is back at the start.
  assert.deepEqual(crowd.createCrowd(), { t: 0, trunks: [-1, -1, -1, -1, -1], freedAt: -1 });
});

test("the bodies the player is kept off: the people in range, the band wider", () => {
  const state = crowd.createCrowd();
  const world = crowd.crowdWorld(state, { saved: false, progress: 0 });
  const bodies = crowd.bodies(world);
  const band = bodies.filter((b) => b.gap === 0.595);
  assert.equal(band.length, 6);
  assert.ok(bodies.some((b) => b.x === 1.92 && b.z === -7 && b.gap === 0.412), "the first steward");
  assert.ok(bodies.some((b) => b.x === 2.87 && b.z === -47.75), "the trapped man");
  assert.equal(bodies.filter((b) => b.gap === 0.412).length, 38 + 1 + 1 + 2 + world.runners.filter((r) => r.inRange).length);
});
