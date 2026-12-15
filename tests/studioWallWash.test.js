const assert = require("node:assert/strict");
const test = require("node:test");
const { SCALLOP, scallopIrradiance, scallopField } = require("../lib/studio/wallWash");

test("a downlight's scallop starts below the ceiling, peaks under its crown and fades down the wall", () => {
  // Directly below the lamp the beam meets the wall only past offset / tan(outer).
  const crown = SCALLOP.offset / Math.tan(SCALLOP.outer);
  assert.equal(scallopIrradiance(0, crown * 0.9), 0);
  assert.ok(scallopIrradiance(0, crown * 1.3) > 0);
  // Brightest a little under the crown, then monotonically dimmer down the wall.
  const samples = [1.4, 1.8, 2.2, 2.6].map((v) => scallopIrradiance(0, v));
  samples.reduce((above, below) => (assert.ok(below < above), below));
  // Symmetric across the lamp's axis, and darker off it.
  assert.equal(scallopIrradiance(0.3, 1.6), scallopIrradiance(-0.3, 1.6));
  assert.ok(scallopIrradiance(0.3, 1.6) < scallopIrradiance(0, 1.6));
});

test("the sampled scallop is normalised and has no visible edge on its plane", () => {
  const columns = 64;
  const rows = 96;
  const field = scallopField(columns, rows);
  assert.equal(Math.max(...field), 1);
  for (const value of field) assert.ok(Number.isFinite(value) && value >= 0);
  const at = (column, row) => field[row * columns + column];
  for (let column = 0; column < columns; column += 1) {
    assert.ok(at(column, 0) < 1e-3, "top row is above the crown");
    assert.ok(at(column, rows - 1) < 0.01, "bottom row has faded out");
  }
  for (let row = 0; row < rows; row += 1) {
    assert.ok(at(0, row) < 0.01 && at(columns - 1, row) < 0.01, "side columns have faded out");
  }
});
