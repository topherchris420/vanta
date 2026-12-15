const assert = require("node:assert/strict");
const test = require("node:test");
const { COLLIDERS, ROOM_PLANS, STUDIO, buildStudioLayout, within, zoneAt } = require("../lib/studio/layout");
const practice = require("../data/practice");
const { HALL, PORTALS, PROBES, boxProject, probeBlendAt, probeIndexAt } = require("../lib/studio/reflectionProbes");

const layout = buildStudioLayout(practice.default ?? practice);

test("every zone has one probe, inside its own room and its own reflection box", () => {
  assert.deepEqual(PROBES.map((probe) => probe.id), layout.zones.map((zone) => zone.id));
  assert.equal(PROBES[HALL].id, "hall");
  for (const probe of PROBES) {
    const [x, y, z] = probe.position;
    assert.ok(within(probe.bounds, x, z), `${probe.id} probe outside its zone`);
    assert.equal(probeIndexAt(x, z), probe.index, `${probe.id} probe reads as another room`);
    for (let i = 0; i < 3; i++) {
      assert.ok(probe.box.min[i] < probe.position[i] && probe.position[i] < probe.box.max[i], `${probe.id} probe outside its box`);
    }
    assert.ok(y > 1.2 && y < STUDIO.height - 1, `${probe.id} probe height`);
  }
});

test("probes stand clear of furniture and of the pendants", () => {
  for (const probe of PROBES) {
    const [x, , z] = probe.position;
    for (const box of COLLIDERS) {
      const dx = Math.max(box.x[0] - x, 0, x - box.x[1]);
      const dz = Math.max(box.z[0] - z, 0, z - box.z[1]);
      assert.ok(Math.hypot(dx, dz) > 0.5, `${probe.id} probe within half a metre of ${box.name ?? "a wall"}`);
    }
    for (const room of layout.rooms) {
      const d = Math.hypot(room.pendant.x - x, room.pendant.y - probe.position[1], room.pendant.z - z);
      assert.ok(d > 1, `${probe.id} probe too close to the ${room.id} pendant`);
    }
  }
});

test("room assignment agrees with the floor plan and keeps stray points in the nearest room", () => {
  for (let x = -9.95; x < 10; x += 0.5) {
    for (let z = -8.95; z < 9; z += 0.5) {
      assert.equal(PROBES[probeIndexAt(x, z)].id, zoneAt(layout.zones, x, z).id, `${x},${z}`);
    }
  }
  assert.equal(PROBES[probeIndexAt(0, -12)].id, "archive");
  assert.equal(PROBES[probeIndexAt(-14, -4)].id, "writing");
  assert.equal(PROBES[probeIndexAt(14, 5)].id, "worlds");
});

test("side rooms are boxed by their wall faces, the nave by its partitions", () => {
  const box = (id) => PROBES.find((probe) => probe.id === id).box;
  assert.deepEqual(box("writing"), { min: [-10, 0, -9], max: [-3.62, 4, -0.12] });
  assert.deepEqual(box("worlds"), { min: [3.62, 0, 0.12], max: [10, 4, 9] });
  for (const id of ["hall", "archive", "music"]) assert.deepEqual(box(id), { min: [-3.38, 0, -9], max: [3.38, 4, 9] });
  // Every side room's box stays inside its zone.
  for (const plan of ROOM_PLANS) {
    const { min, max } = box(plan.id);
    if (plan.id === "music") continue;
    assert.ok(min[0] >= plan.bounds.x[0] && max[0] <= plan.bounds.x[1] && min[2] >= plan.bounds.z[0] && max[2] <= plan.bounds.z[1]);
  }
});

test("doorways cross-fade the two probes, walls do not", () => {
  for (const portal of PORTALS) {
    const mid = (portal.span[0] + portal.span[1]) / 2;
    const point = (across) => (portal.axis === "z" ? [portal.at + across, mid] : [mid, portal.at + across]);
    // Half and half on the plane of the opening, from either side.
    for (const eps of [-1e-6, 1e-6]) {
      const blend = probeBlendAt(...point(eps));
      assert.ok(Math.abs(blend.weight - 0.5) < 1e-3, `${portal.joins} at the opening`);
      assert.deepEqual(new Set([blend.zone, blend.other]), new Set(portal.zones));
    }
    // Gone a fade's width away.
    assert.equal(probeBlendAt(...point(portal.fade + 0.05)).weight, 0);
    assert.equal(probeBlendAt(...point(-portal.fade - 0.05)).weight, 0);
    // Continuous across the opening: the mix seen from each side matches.
    const a = probeBlendAt(...point(-0.01));
    const b = probeBlendAt(...point(0.01));
    const share = (blend, zone) => (blend.zone === zone ? 1 - blend.weight : 0) + (blend.other === zone ? blend.weight : 0);
    for (const zone of portal.zones) assert.ok(Math.abs(share(a, zone) - share(b, zone)) < 0.05);
  }
  // Library side of the solid cross wall, far from its doorway.
  assert.equal(probeBlendAt(-5, -0.13).weight, 0);
  // The middle of a room.
  assert.equal(probeBlendAt(-6.8, -4.5).weight, 0);
});

test("box projection: rays from the probe are unchanged, other rays land on the wall they hit", () => {
  const hall = PROBES[HALL];
  const normalize = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
  const dir = normalize([0.3, 0.2, -1]);
  const fromProbe = normalize(boxProject(dir, hall.position, hall));
  fromProbe.forEach((c, i) => assert.ok(Math.abs(c - dir[i]) < 1e-9));

  // From the desk, looking straight at the north glass: the probe must look
  // at the same point of the glass, so the direction changes.
  const desk = [2, 1, -3];
  const north = boxProject([0, 0, -1], desk, hall);
  const hit = north.map((c, i) => c + hall.position[i]);
  assert.ok(Math.abs(hit[2] - hall.box.min[2]) < 1e-9);
  assert.ok(Math.abs(hit[0] - 2) < 1e-9 && Math.abs(hit[1] - 1) < 1e-9);

  // Straight down onto the floor beneath a point.
  const down = boxProject([0, -1, 0], [1, 1.2, 2], hall).map((c, i) => c + hall.position[i]);
  assert.deepEqual(down.map((c) => Number(c.toFixed(9))), [1, 0, 2]);

  // A point behind the wall face is pulled inside first; no NaNs from axis-aligned rays.
  const outside = boxProject([1, 0, 0], [-12, 1, -4], PROBES[0]);
  assert.ok(outside.every(Number.isFinite));
  assert.ok(Math.abs(outside[0] + PROBES[0].position[0] - PROBES[0].box.max[0]) < 1e-9);
});
