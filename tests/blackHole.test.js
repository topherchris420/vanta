const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const disk = require("../lib/blackHole/disk.json");
const { ARCHIVE_DETAIL } = require("../lib/signalExperience");
const {
  CRITICAL_IMPACT, INNERMOST_ORBIT, PHOTON_SPHERE, RS,
  advance, follow, impact, launch, shadowAngle, shift,
} = require("../lib/blackHole/geodesic");

const ROOT = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts));

// The step the shader takes at full detail, and the coarser one on Light.
const STEPS = Object.values(ARCHIVE_DETAIL).map((detail) => (2 * Math.PI) / detail.lightSteps);

test("the shadow's edge is where theory puts it, near and far", () => {
  for (const h of STEPS) {
    for (const r of [3, 6, 11.2, 40]) {
      let inside = 0;
      let outside = Math.PI / 2;
      for (let i = 0; i < 40; i += 1) {
        const middle = (inside + outside) / 2;
        // A ray that circles for the whole limit is on the edge itself.
        if (follow(r, middle, h).captured === false) outside = middle;
        else inside = middle;
      }
      const error = Math.abs(inside / shadowAngle(r) - 1);
      assert.ok(error < 0.001, `step ${h}, distance ${r}: off by ${(error * 100).toFixed(3)}%`);
    }
  }
});

test("starlight is bent by Einstein's angle", () => {
  const far = 1e5;
  for (const b of [40, 120, 400]) {
    const { turned } = follow(far, Math.asin(b / far), 0.02);
    // A straight line sweeps pi, less the angle the camera already stands at.
    const bent = turned - (Math.PI - Math.asin(b / far));
    const expected = (2 * RS) / b + ((15 * Math.PI) / 16) * (RS / b) ** 2;
    assert.ok(Math.abs(bent / expected - 1) < 0.01, `b ${b}: ${bent} against ${expected}`);
  }
});

test("light can circle at the photon sphere, and a ray keeps its impact parameter", () => {
  let ray = { u: RS / PHOTON_SPHERE, v: 0 };
  for (let i = 0; i < 60; i += 1) ray = advance(ray, 0.1);
  assert.ok(Math.abs(RS / ray.u - PHOTON_SPHERE) < 1e-6);
  assert.ok(Math.abs(impact(ray) - CRITICAL_IMPACT) < 1e-6);

  ray = launch(11, 0.2);
  const before = impact(ray);
  while (ray.u > 0.02) ray = advance(ray, 0.1);
  assert.ok(Math.abs(impact(ray) / before - 1) < 0.001);
});

test("the disk starts at the last stable orbit, and its near side is bluer", () => {
  assert.equal(disk.innerRadius, INNERMOST_ORBIT);
  assert.ok(disk.gasExtent > disk.outerRadius, "the gas texture holds the whole disk");
  // Face on, only gravity and slowed clocks: sqrt(1 - 3M/r) at r = 6M.
  assert.ok(Math.abs(shift(INNERMOST_ORBIT, 1, 0) - Math.SQRT1_2) < 1e-9);
  assert.ok(shift(2, 2, 1) > 1);
  assert.ok(shift(2, 2, -1) < shift(2, 2, 0));
});

test("the runtime and the effects it plays are served with the site", () => {
  const served = path.join(ROOT, "public", "effekseer");
  for (const name of ["gas", "flare"]) {
    const effect = read("public", "effekseer", `${name}.efkefc`);
    assert.equal(effect.subarray(0, 4).toString("latin1"), "EFKE", `${name} is an Effekseer project`);
    assert.ok(effect.includes("BIN_"), `${name} carries what the runtime plays`);
    assert.ok(effect.includes(Buffer.from("plasma.png", "utf16le")), `${name} names its texture by a path beside it`);
  }
  assert.deepEqual([...read("public", "effekseer", "effekseer.wasm").subarray(0, 4)], [0, 0x61, 0x73, 0x6d]);
  assert.match(read("public", "effekseer", "LICENSE.txt").toString(), /MIT License/);
  assert.ok(fs.existsSync(path.join(served, "effekseer.min.js")));
  assert.ok(fs.existsSync(path.join(served, "plasma.png")));
});

test("the gas and the light that crosses it agree about the disk", () => {
  assert.ok(disk.gasExtent >= disk.outerRadius, "the picture of the gas holds all of it");
  // Both must read the one file. A copied number would drift.
  assert.match(read("lib", "blackHole", "hole.js").toString(), /from "\.\/disk\.json"/);
  assert.match(read("lib", "blackHole", "gas.js").toString(), /from "\.\/disk\.json"/);
  const author = read("scripts", "effekseer", "Author.cs").toString();
  for (const name of ["innerRadius", "outerRadius", "orbitRate"]) assert.ok(author.includes(`"${name}"`), name);
});

test("the gas opens no sound device, and a still is never covered by a stopped canvas", () => {
  // Effekseer's runtime makes an AudioContext as it starts. The site makes none
  // before a visitor asks for sound: see scripts/studioBrowserChecks.js.
  const gas = read("lib", "blackHole", "gas.js").toString();
  assert.match(gas, /withoutSound\(\(\) =>\s*context\.init\(/);
  assert.equal(gas.match(/context\.init\(/g).length, 1);
  assert.match(read("styles", "Archive.module.css").toString(), /\[data-webgl="fallback"\] canvas \{ display: none !important; \}/);
});

test("near the photon ring both live tiers resolve winding rays within the angular budget", () => {
  // Shadow size alone scarcely changes if the step is doubled, but the
  // direction of an escaping ray near the critical angle can change sharply.
  for (const step of STEPS) {
    const h = Number(step.toFixed(6)); // the shader's literal
    const limit = Math.ceil(9.6 / step);
    for (const r of [3, 6, 11.2, 40]) {
      for (const offset of [0.002, 0.005, 0.01, 0.05, 0.1]) {
        const edge = shadowAngle(r);
        const angle = edge * (1 + offset);
        const fine = follow(r, angle, 0.001, 16000);
        const actual = follow(r, angle, h, limit);
        assert.equal(fine.captured, false);
        assert.equal(actual.captured, false);
        assert.equal(follow(r, edge * (1 - offset), h, limit).captured, true);
        assert.ok(Math.abs(actual.turned - fine.turned) < 0.0015, `h=${h} r=${r} offset=${offset}`);
      }
    }
  }
});
