const test = require("node:test");
const assert = require("node:assert/strict");
const {
  EXPOSURE,
  FIXED_EXPOSURE,
  METER,
  adapt,
  adaptationRate,
  compensatedEv100,
  compensationEV,
  fixedExposure,
  heldEv100,
  logAverage,
  meterWeight,
  targetEV,
} = require("../lib/studio/exposure");

test("the meter weights the centre of the frame over its edges", () => {
  const centre = meterWeight(0.5, 0.5 + METER.centerY / 2);
  assert.ok(Math.abs(centre - 1) < 1e-9);
  assert.ok(meterWeight(0.5, 0.5) > meterWeight(0, 0.5));
  assert.ok(meterWeight(0.5, 0.5) > meterWeight(0.5, 1));
  for (const [u, v] of [[0, 0], [1, 1], [0, 1], [1, 0]]) {
    const corner = meterWeight(u, v);
    assert.ok(corner >= METER.edgeWeight && corner < 0.5, `corner ${u},${v}: ${corner}`);
  }
  // Symmetric left to right.
  assert.ok(Math.abs(meterWeight(0.2, 0.4) - meterWeight(0.8, 0.4)) < 1e-12);
});

test("the log average ignores black and caps a blazing window", () => {
  assert.ok(Math.abs(logAverage([0.2, 0.2, 0.2]) - 0.2) < 1e-12);
  assert.ok(Math.abs(logAverage([0.05, 0.8]) - 0.2) < 1e-12);
  // A pure black pixel does not send the average to zero.
  assert.ok(logAverage([0, 0.2]) >= Math.sqrt(METER.floor * 0.2) - 1e-12);
  // A very bright pixel counts as the ceiling.
  assert.ok(Math.abs(logAverage([1e6]) - METER.ceiling) < 1e-9);
  // Weights pull toward the weighted sample.
  assert.ok(logAverage([0.05, 0.8], [3, 1]) < 0.2);
});

test("a darker scene is exposed up, but never fully: night stays a night", () => {
  const day = 0.18;
  const night = 0.02;
  const evDay = targetEV(day);
  const evNight = targetEV(night);
  assert.ok(evNight > evDay);
  const shownDay = day * 2 ** evDay;
  const shownNight = night * 2 ** evNight;
  assert.ok(shownNight < shownDay * 0.75, `${shownNight} vs ${shownDay}`);
  // At the reference the scene lands on the key.
  assert.ok(Math.abs(EXPOSURE.reference * 2 ** targetEV(EXPOSURE.reference) - EXPOSURE.key) < 1e-9);
  // Monotonic.
  let previous = Infinity;
  for (let l = 1e-3; l < 100; l *= 1.5) {
    const ev = targetEV(l);
    assert.ok(ev <= previous);
    previous = ev;
  }
});

test("after dark the same room is exposed lower", () => {
  for (const l of [0.01, 0.05, 0.2]) assert.ok(targetEV(l, 1) < targetEV(l, 0));
  assert.ok(targetEV(0.05, 0.5) < targetEV(0.05, 0) && targetEV(0.05, 0.5) > targetEV(0.05, 1));
});

test("exposure is clamped at both ends", () => {
  assert.equal(targetEV(1e-6), EXPOSURE.maxEV);
  assert.equal(targetEV(1e6), EXPOSURE.minEV);
  assert.equal(targetEV(1e-6, 1), EXPOSURE.nightMaxEV);
  assert.ok(EXPOSURE.nightMaxEV < EXPOSURE.maxEV);
  assert.ok(EXPOSURE.minEV < 0 && EXPOSURE.maxEV > 0);
});

test("adaptation is frame-rate independent and faster toward bright", () => {
  const one = adapt(0, 2, 1 / 30);
  const two = adapt(adapt(0, 2, 1 / 60), 2, 1 / 60);
  assert.ok(Math.abs(one - two) < 1e-9);
  // Toward a brighter scene (lower exposure) the eye moves faster.
  const towardBright = Math.abs(adapt(0, -1, 0.1) - 0);
  const towardDark = Math.abs(adapt(0, 1, 0.1) - 0);
  assert.ok(towardBright > towardDark);
  assert.equal(adaptationRate(0), 0);
  assert.ok(adaptationRate(10) > 0.99);
  assert.equal(adaptationRate(-1), 0);
});

test("reduced motion and frames on demand converge at once", () => {
  assert.equal(adaptationRate(1 / 60, { instant: true }), 1);
  assert.equal(adapt(0, 1.5, 1 / 60, { instant: true }), 1.5);
  assert.equal(adapt(NaN, 1.5, 1 / 60), 1.5);
  assert.equal(adaptationRate(NaN), 1);
});

test("the Light tier exposes by day and night", () => {
  assert.equal(fixedExposure(0), FIXED_EXPOSURE.day);
  assert.equal(fixedExposure(1), FIXED_EXPOSURE.night);
  assert.equal(fixedExposure(2), FIXED_EXPOSURE.night);
  assert.equal(fixedExposure(undefined), FIXED_EXPOSURE.day);
  const mid = fixedExposure(0.5);
  assert.ok(mid > Math.min(FIXED_EXPOSURE.day, FIXED_EXPOSURE.night));
  assert.ok(mid < Math.max(FIXED_EXPOSURE.day, FIXED_EXPOSURE.night));
});

test("Ultra holds the metered EV100 as the eye would: partly, night held back, clamped", () => {
  const hold = 9;
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);
  close(heldEv100(hold, 0, hold), hold);
  // Two stops brighter than the held level: the camera follows 78% of them.
  close(heldEv100(hold + 2, 0, hold), hold + EXPOSURE.strength * 2);
  close(heldEv100(hold - 2, 0, hold), hold - EXPOSURE.strength * 2);
  // After dark the same reading is held 1.4 stops darker.
  close(heldEv100(hold, 1, hold), hold + EXPOSURE.nightBias);
  // A black room opens the camera 3 stops by day, 1.5 at night; a blazing one closes it 2.5.
  close(heldEv100(-20, 0, hold), hold - EXPOSURE.maxEV);
  close(heldEv100(-20, 1, hold), hold - EXPOSURE.nightMaxEV);
  close(heldEv100(40, 0, hold), hold - EXPOSURE.minEV);
});

test("iris compensation adjusts either exposure in stops without altering adaptation", () => {
  for (const stops of [0, 0.25, -1.5, 2]) assert.equal(compensationEV(stops), stops);
  assert.equal(compensationEV(-100), -3);
  assert.equal(compensationEV(100), 3);
  for (const invalid of [NaN, Infinity, undefined, "1"]) assert.equal(compensationEV(invalid), 0);
  for (const base of [fixedExposure(0), fixedExposure(1), 2 ** targetEV(0.12)]) {
    assert.equal(base * 2 ** compensationEV(1), base * 2);
    assert.equal(base * 2 ** compensationEV(-1), base / 2);
  }
});

test("Ultra takes the visitor's exposure after metering: +1 EV opens the camera a stop", () => {
  const held = heldEv100(10, 0, 7);
  // EV100 is a darker picture as it rises: a brighter one is a lower EV100.
  assert.equal(compensatedEv100(held, 1), held - 1);
  assert.equal(compensatedEv100(held, -2), held + 2);
  // The same limits and the same refusal of bad input as the other tiers.
  assert.equal(compensatedEv100(held, 9), held - 3);
  assert.equal(compensatedEv100(held, -9), held + 3);
  assert.equal(compensatedEv100(held, NaN), held);
});
