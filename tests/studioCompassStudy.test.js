const assert = require("node:assert/strict");
const test = require("node:test");
const practice = require("../data/practice");
const { compassStudy, MAX_TURNS } = require("../lib/studio/compassStudy");
const { buildStudioLayout } = require("../lib/studio/layout");

test("one unchanged compass opening finds all six vertices and returns to its start", () => {
  const finished = compassStudy();
  assert.equal(finished.closed, true);
  assert.deepEqual(finished.activePoint, { x: 0, y: -1 });
  assert.equal(new Set(finished.vertices).size, 6);
  for (const [i, point] of finished.vertices.entries()) {
    const next = finished.vertices[(i + 1) % MAX_TURNS];
    assert.ok(Math.abs(Math.hypot(point.x, point.y) - finished.radius) < 1e-12);
    assert.ok(Math.abs(Math.hypot(point.x - next.x, point.y - next.y) - finished.chordLength) < 1e-12);
    const dot = point.x * next.x + point.y * next.y;
    assert.ok(Math.abs(Math.acos(dot) * 180 / Math.PI - finished.centralAngle) < 1e-12);
    assert.ok(point.x * next.y - next.x * point.y > 0, "each step follows the same direction");
  }
});

test("the study starts with one puncture and closes only at the sixth step", () => {
  for (let turns = 0; turns <= MAX_TURNS; turns += 1) {
    const study = compassStudy(turns);
    assert.equal(study.vertices.length, Math.min(turns + 1, MAX_TURNS));
    assert.equal(study.closed, turns === MAX_TURNS);
    assert.equal(study.activePoint, study.vertices[turns % MAX_TURNS]);
  }
  for (const invalid of [-1, 7, 0.5, "2", NaN]) {
    assert.throws(() => compassStudy(invalid), RangeError);
  }
});

test("the study is indexed to its bench without competing with the neighboring hotspot", () => {
  const { objects, furniture } = buildStudioLayout(practice);
  const study = objects.find((object) => object.id === "compass-study");
  const neighbor = objects.find((object) => object.id === "work-rain");
  const bench = furniture.find((part) => part.name === "bench-south");
  assert.equal(study.kind, "compass-study");
  assert.equal(study.room, "instruments");
  const [x, , z] = study.hit.c;
  assert.ok(x > bench.x[0] && x < bench.x[1] && z > bench.z[0] && z < bench.z[1]);
  assert.ok(neighbor.hit.c[0] + neighbor.hit.s[0] / 2 < x - study.hit.s[0] / 2);
});
