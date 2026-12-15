const assert = require("node:assert/strict");
const test = require("node:test");
const daylight = require("../lib/studio/daylight");
const { WALLS } = require("../lib/studio/layout");
const { firstWallHit, shaftReach } = require("../lib/studio/sunShaft");

const travel = daylight.sunDirection.map((value) => -value);

test("a ray finds the first wall in front of it and ignores the one behind", () => {
  const walls = [{ x: [-1, 1], z: [4, 5] }, { x: [-1, 1], z: [-5, -4] }, { x: [-1, 1], z: [8, 9] }];
  assert.equal(firstWallHit([0, 0], [0, 1], walls), 4);
  assert.equal(firstWallHit([0, 0], [1, 0], walls), Infinity);
});

test("window light stops at the partitions instead of crossing into the next room", () => {
  for (const window of daylight.WINDOWS) {
    const reach = shaftReach(window, travel, WALLS);
    reach.forEach((distance) => assert.ok(distance > 0 && distance < 30));
    // Where each edge of the beam stops is inside the studio's shell and is
    // never past the nave partition the low sun is travelling toward.
    window.span.forEach((a, index) => {
      const start = window.wall === "north" ? [a, -9] : [-10, a];
      const x = start[0] + travel[0] * reach[index];
      const z = start[1] + travel[2] * reach[index];
      assert.ok(x <= 10.05 && z <= 9.05, `${window.wall} ${a} lands inside`);
      if (start[0] < -3.62) assert.ok(x <= -3.6, `${window.wall} ${a} stops at the west partition`);
    });
  }
});
