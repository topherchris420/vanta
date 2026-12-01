const assert = require("node:assert/strict");
const test = require("node:test");
const goetia = require("../data/goetia/spirits.json");
const {
  createResumeGate, STEPS, BAR_RATIOS, METALS, INTERVAL,
  frequency, voice, length, circlePlan, rankPlan, planEnd, tint, angle, nearest,
} = require("../lib/studio/seventyTwo");

const { spirits } = goetia;
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test("seventy-two equal steps fill exactly one octave from A3", () => {
  assert.equal(STEPS, 72);
  assert.equal(frequency(1), 220);
  assert.ok(close(frequency(73), 440));
  for (let step = 1; step < 73; step++) assert.ok(close(frequency(step + 1) / frequency(step), 2 ** (1 / 72)));
  assert.throws(() => frequency(0), RangeError);
  assert.throws(() => frequency(74), RangeError);
  assert.throws(() => frequency(1.5), RangeError);
});

test("every metal the book names has a voice and a tint", () => {
  const named = new Set(goetia.ranks.flatMap((rank) => rank.metals));
  assert.deepEqual([...named].sort(), Object.keys(METALS).sort());
  for (const spirit of spirits) assert.ok(voice(spirit.metals, spirit.n).length > 0, spirit.name);
});

test("a struck metal sounds the free-bar modes; mercury does not strike", () => {
  const bael = voice(["gold"], 1);
  assert.equal(bael.length, BAR_RATIOS.length);
  assert.ok(bael.every((p, i) => close(p.f / 220, BAR_RATIOS[i])));
  assert.ok(bael.every((p, i) => i === 0 || p.decay < bael[i - 1].decay), "higher modes die sooner");
  const marbas = voice(["mercury"], 5);
  assert.ok(marbas.every((p) => p.kind === "liquid" && p.attack > 0.1 && p.vibratoCents > 0));
  assert.ok(voice(["lead"], 50)[0].decay < voice(["silver"], 4)[0].decay);
});

test("a spirit with several metals sounds each at an equal share", () => {
  const botis = spirits.find((s) => s.name === "Botis");
  assert.deepEqual(botis.metals, ["mercury", "copper", "silver"]);
  const partials = voice(botis.metals, botis.n);
  const totals = {};
  for (const p of partials) totals[p.metal] = (totals[p.metal] ?? 0) + (p.f === partials.find((q) => q.metal === p.metal).f ? p.level : 0);
  assert.ok(close(totals.mercury, 1 / 3) && close(totals.copper, 1 / 3) && close(totals.silver, 1 / 3));
  assert.throws(() => voice([], 1), RangeError);
  assert.throws(() => voice(["iron"], 1), RangeError);
});

test("the circle plays all seventy-two in order and closes on the octave", () => {
  const plan = circlePlan(spirits);
  assert.equal(plan.length, 73);
  assert.deepEqual(plan.slice(0, 72).map((e) => e.step), spirits.map((s) => s.n));
  assert.ok(plan.slice(1, 72).every((e, i) => close(e.t - plan[i].t, INTERVAL)));
  assert.deepEqual(plan.at(-1), { index: 0, step: 73, t: 72 * INTERVAL + INTERVAL * 1.5 });
  const end = planEnd(plan, spirits);
  assert.ok(end > plan.at(-1).t && end < plan.at(-1).t + 5);
});

test("a rank plays only its members, in the book's order", () => {
  const kings = rankPlan(spirits, "king");
  assert.deepEqual(kings.map((e) => e.step), [1, 9, 13, 20, 32, 45, 51, 61, 68]);
  assert.equal(rankPlan(spirits, "knight").length, 1);
  assert.equal(rankPlan(spirits, "duke").length, 23);
  assert.ok(kings.every((e, i) => i === 0 || e.t > kings[i - 1].t));
});

test("tints: one colour, or equal bands for several metals", () => {
  assert.equal(tint(["gold"]), METALS.gold.tint);
  const earl = tint(["copper", "silver"]);
  assert.match(earl, /^linear-gradient\(90deg, /);
  assert.ok(earl.includes(`${METALS.copper.tint} 50.00%`) && earl.includes(`${METALS.silver.tint} 50.00%`));
});

test("positions run clockwise from the top, five degrees apart", () => {
  assert.equal(angle(1), 0);
  assert.equal(angle(19), 90);
  assert.equal(angle(72), 355);
  for (let n = 1; n <= 72; n++) assert.equal(nearest(angle(n)), n);
  assert.equal(nearest(358), 1);
  assert.equal(nearest(-3), 72);
  assert.equal(nearest(2.4), 1);
  assert.equal(nearest(2.6), 2);
});

test("a single strike is short enough to arpeggiate", () => {
  assert.ok(length(voice(["lead"], 50)) < 0.6);
  assert.ok(length(voice(["silver"], 4)) < 4.5);
});


test("a pending audio resume cannot start or report an error after cancellation", async () => {
  const gate = createResumeGate();
  let finish, fail;
  const context = { state: "running", resume: () => new Promise((resolve, reject) => {
    finish = resolve;
    fail = reject;
  }) };
  const unexpected = () => assert.fail("cancelled request should do nothing");
  const pending = gate.run(context, () => true, unexpected, unexpected);
  gate.cancel();
  finish();
  await pending;

  const rejected = gate.run(context, () => true, unexpected, unexpected);
  gate.cancel();
  fail(new Error("The context was closed"));
  await rejected;
});

test("only a current, visible audio request can start; a current failure is reported", async () => {
  const gate = createResumeGate();
  let finish, visible = true, started = 0, errors = 0;
  const context = { state: "running", resume: () => new Promise(resolve => { finish = resolve; }) };
  const run = () => gate.run(context, () => visible, () => { started++; }, () => { errors++; });
  const hidden = run();
  visible = false;
  finish();
  await hidden;
  assert.equal(started, 0);
  visible = true;
  const old = run();
  const finishOld = finish;
  const latest = run();
  finishOld();
  finish();
  await Promise.all([old, latest]);
  assert.equal(started, 1);
  context.state = "suspended";
  const blocked = run();
  finish();
  await blocked;
  assert.equal(started, 1);
  assert.equal(errors, 1);
});
