const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const survey = require("../lib/titanic/survey");

const SURVEY_GD = fs.readFileSync(path.join(__dirname, "../games/folio/game/survey.gd"), "utf8");
// Godot writes 14 as "14." and 0.76 as ".76".
const gd = (n) => (Number.isInteger(n) ? `${n}.` : String(n).replace(/^(-?)0\./, "$1."));
const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test("the twelve stations are survey.gd's, word for word", () => {
  assert.equal(survey.STOPS.length, 12);
  for (const stop of survey.STOPS) {
    assert.ok(SURVEY_GD.includes(`["${stop.name}","${stop.lines[0]}",`), `not in survey.gd: ${stop.name}`);
    assert.ok(SURVEY_GD.includes(`"${stop.lines[1]}",Vector3(${stop.target.map(gd).join(",")}),`), `not in survey.gd: ${stop.lines[1]}`);
  }
  assert.deepEqual(survey.STOPS[0], { name: "The liner", lines: ["About 269 metres from stern to bow. The four funnels lean aft.", "Here the ship sits level, so you can follow the line of the decks."], target: [14, -1, -75], radius: 193, angle: 0.123, elevation: 0.231, fov: 51 });
  assert.deepEqual(survey.STOPS[11].target, [10.61, -9.09, -202.74]);
});

test("a station opens at its own view, with a fade unless motion is calm", () => {
  const sv = survey.createSurvey();
  assert.equal(sv.index, 0);
  survey.change(sv, 3);
  assert.equal(sv.angle, -0.48);
  assert.equal(sv.elevation, 0.367);
  assert.equal(sv.radius, 12.6);
  assert.equal(sv.fade, 0.21);
  survey.change(sv, 3, { calm: true });
  assert.equal(sv.fade, 0);
});

test("browsing wraps both ways", () => {
  const sv = survey.createSurvey();
  survey.step(sv, -1);
  assert.equal(sv.index, 11);
  survey.step(sv, 1);
  assert.equal(sv.index, 0);
  assert.equal(survey.label(sv), "EXTERIOR MODEL     /     01     OF     12");
});

test("dragging orbits and keeps above the sea and short of overhead", () => {
  const sv = survey.createSurvey();
  survey.orbit(sv, 100, 0);
  near(sv.angle, 0.123 - 0.5);
  survey.orbit(sv, 0, 10000);
  assert.equal(sv.elevation, 1.413);
  survey.orbit(sv, 0, -10000);
  assert.equal(sv.elevation, 0.014);
});

test("zoom stays within 0.61 and 1.36 of the station's distance", () => {
  const sv = survey.createSurvey();
  for (let i = 0; i < 50; i += 1) survey.zoom(sv, 0.925);
  near(sv.radius, 193 * 0.61);
  for (let i = 0; i < 50; i += 1) survey.zoom(sv, 1.08);
  near(sv.radius, 193 * 1.36);
});

test("keys turn, lift and zoom at survey.gd's rates, and the fade runs out", () => {
  const sv = survey.createSurvey();
  survey.tick(sv, 0.5, { right: true });
  near(sv.angle, 0.123 + 0.55);
  survey.tick(sv, 0.5, { up: true });
  near(sv.elevation, 0.231 + 0.37);
  survey.tick(sv, 0.1, { farther: true });
  near(sv.radius, 193 * (1 + 0.1 * 0.73));
  survey.tick(sv, 10, { up: true });
  assert.equal(sv.elevation, 1.41);
  assert.equal(sv.fade, 0);
});

test("the camera sits on survey.gd's orbit around the station", () => {
  const sv = survey.createSurvey();
  survey.change(sv, 1);
  const { position, target, fov, tilt } = survey.pose(sv);
  const [a, e, r] = [1.49, 0.079, 12.3];
  near(position[0], 14 - r * Math.cos(a) * Math.cos(e));
  near(position[1], -6.88 + r * Math.sin(e));
  near(position[2], 58.86 + r * Math.sin(a) * Math.cos(e));
  assert.deepEqual(target, [14, -6.88, 58.86]);
  assert.equal(fov, 46);
  assert.equal(tilt, -0.055);
});

test("the survey's panel says what survey.gd's paint() says", () => {
  const ui = survey.UI;
  for (const line of [ui.brand, ui.prior, ui.next, ui.reset, ui.done, ui.controls.keys, ui.controls.touch]) {
    assert.ok(SURVEY_GD.includes(`"${line}"`), `not in survey.gd: ${line}`);
  }
});
