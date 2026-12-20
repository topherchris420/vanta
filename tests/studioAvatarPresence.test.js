const assert = require("node:assert/strict");
const test = require("node:test");
const { createChriswPresence, openingReflection } = require("../lib/studio/avatarPresence");
const { OBJECTS } = require("../lib/studio/layout");
const { yawToward } = require("../lib/studio/navigation");

const initial = { mode: "walk", x: 0, z: 3.1, yaw: 0, dt: 0.1,
  active: false, reduced: false, showAvatar: true };
const step = (update, point, count) => {
  let frame;
  for (let i = 0; i < count; i += 1) frame = update({ ...initial, ...point });
  return frame;
};

test("the opening keeps its book and gradually looks up, even without visitor input", () => {
  const update = createChriswPresence(OBJECTS);
  assert.equal(step(update, { mode: "intro" }, 1).weights.reading, 1);
  assert.equal(step(update, { mode: "intro" }, 120).weights.reflection, 1);
  assert.equal(openingReflection(7.9), 0);
  assert.ok(openingReflection(9.2) > 0 && openingReflection(9.2) < 1);
  assert.equal(openingReflection(16), 0);
  const still = step(update, { mode: "intro", reduced: true }, 60);
  assert.deepEqual(still.weights, { reading: 1, reflection: 0, writing: 0, music: 0 });
});

test("idle gestures are tied to the actual reading table, desk, synthesizer and north glass", () => {
  const reading = OBJECTS.find(({ id }) => id === "book-location-papers");
  const keyboard = OBJECTS.find(({ id }) => id === "keyboard");
  for (const [kind, point] of [
    ["reading", { x: reading.stand[0], z: reading.stand[1] }],
    ["writing", { x: 0.74, z: 0.64, yaw: yawToward(0.74, 0.64, 0.8, -0.18) }],
    ["music", { x: keyboard.stand[0], z: keyboard.stand[1] }],
    ["reflection", { x: 0, z: -8.45 }],
  ]) {
    const update = createChriswPresence(OBJECTS);
    assert.equal(step(update, point, 21).weights[kind], 0, "waits until idle");
    assert.ok(step(update, point, 26).weights[kind] > 0.96, kind);
    assert.equal(step(createChriswPresence(OBJECTS), { ...point, yaw: 1.2 }, 70).weights[kind], 0,
      "does not perform if looking away from the object");
  }
});

test("input fades an idle gesture before re-arming and reduced motion is immediate", () => {
  const update = createChriswPresence(OBJECTS);
  const point = { x: 0.74, z: 0.64 };
  const writing = step(update, point, 49).weights.writing;
  assert.ok(writing > 0.96);
  assert.ok(step(update, { ...point, active: true }, 1).weights.writing < 0.31);
  assert.ok(step(update, point, 22).weights.writing < 0.0001);
  assert.equal(step(update, { ...point, reduced: true }, 1).weights.writing, 0);
  assert.equal(step(update, { ...point, showAvatar: false }, 60).weights.writing, 0);
  assert.equal(step(update, { ...point, mode: "focus" }, 60).weights.writing, 0);
});

test("writing and music include a rest instead of strobing indefinitely", () => {
  const update = createChriswPresence(OBJECTS);
  const point = { x: 0.74, z: 0.64 };
  assert.ok(step(update, point, 57).weights.writing > 0.96);
  assert.ok(step(update, point, 101).weights.writing < 0.002);
  assert.ok(step(update, point, 44).weights.writing > 0.9);
});

test("reading tracks a line, the portrait looks up and reduced motion suppresses blinks", () => {
  const { Vector3 } = require("three");
  const { readingGaze } = require("../lib/studio/avatarPresence");
  const gaze = (time, portrait = false, reduced = false) => {
    const eyes = new Vector3();
    readingGaze(eyes, time, time, 1, 0, 0, 0, portrait, reduced);
    return eyes;
  };
  assert.ok(gaze(0).x < 0 && gaze(2.7).x > 0 && gaze(3.125).x < 0);
  assert.ok(gaze(1).y > 0);
  assert.deepEqual(gaze(1, true).toArray(), [0, 0, 0]);
  let closed = 0;
  for (let i = 0; i < 2000; i++) {
    const t = i / 100, eye = gaze(t);
    assert.ok(Math.abs(eye.x) <= .0065 && eye.z >= 0 && eye.z <= 1);
    if (eye.z > .9) closed++;
    assert.deepEqual(gaze(t, false, true), gaze(0, false, true));
    assert.equal(gaze(t, true, true).z, 0);
  }
  assert.ok(closed > 0 && closed < 125);
});
