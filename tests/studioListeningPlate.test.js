const assert = require("node:assert/strict");
const test = require("node:test");

const { plateInput, plateResponse, nodalDiagram, SILENT_PLATE_INPUT } = require("../lib/studio/listeningPlate");
const { chladniModeAt, stepGrains } = require("../lib/studio/instruments");
const { fillRoomTone } = require("../lib/studio/roomTone");

test("quiet and flat-spectrum inputs do not make the plate jump to a random mode", () => {
  const quiet = new Float32Array(4096);
  const spectrum = new Float32Array(2048).fill(-35);
  assert.equal(plateInput(spectrum, quiet, 48000, 4096), SILENT_PLATE_INPUT);
  assert.equal(plateInput(spectrum, quiet.fill(0.32), 48000, 4096), SILENT_PLATE_INPUT);
});

test("strongest measured peak is interpolated and its level changes response", () => {
  const waveform = new Float32Array(4096).fill(0.12);
  const spectrum = new Float32Array(2048).fill(-100);
  // A 240 Hz peak on bins 19–21 at 48 kHz with a 4,096 sample FFT.
  const exact = 240 * 4096 / 48000;
  for (let bin = 19; bin <= 22; bin += 1) spectrum[bin] = -24 - 6 * (bin - exact) ** 2;
  const reading = plateInput(spectrum, waveform, 48000, 4096);
  assert.ok(Math.abs(reading.frequency - 240) < 0.001);
  assert.ok(plateResponse(reading.frequency, reading.energy) > 0.38);
  assert.ok(plateResponse(275, reading.energy) < 0.01);
  assert.equal(plateResponse(null, 0), 0);
});

test("contours are stable, finite, mode specific, and the zero field has no drawn crossing", () => {
  const low = nodalDiagram(1, 2);
  assert.equal(low, nodalDiagram(1, 2));
  assert.equal(nodalDiagram(2, 2), "");
  assert.match(low, /^M[\d.]+ [\d.]+L/);
  assert.ok(!low.includes("NaN"));
  assert.notEqual(low, nodalDiagram(2, 3));
});

test("lower tiers do not update grain positions they never draw", () => {
  const grains = new Float32Array([0.1, 0.7, 0.9, -0.2]);
  const preserved = grains.slice(2);
  stepGrains(grains, chladniModeAt(240), { count: 1, random: () => 0.5 });
  assert.deepEqual(grains.slice(2), preserved);
  assert.notEqual(grains[0], new Float32Array([0.1])[0]);
});

test("the commissioned room tone is reproducible, bounded, and loop-safe", () => {
  const a = fillRoomTone(new Float32Array(2048), 48000);
  const b = fillRoomTone(new Float32Array(2048), 48000);
  assert.deepEqual(a, b);
  assert.equal(a[0], a[a.length - 1]);
  assert.ok(a.some((value) => value > 0));
  assert.ok(a.every((value) => Number.isFinite(value) && Math.abs(value) <= 0.6));
});
