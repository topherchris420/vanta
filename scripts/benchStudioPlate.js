const { performance } = require("node:perf_hooks");
const { chladniModeAt, scatterGrains, stepGrains } = require("../lib/studio/instruments");
const { TIERS } = require("../lib/studio/quality");

const mode = chladniModeAt(240);
const runs = 9;
const warmupSteps = 20;
const steps = 120;
const allocated = TIERS.high.plateParticles;
const results = Object.values(TIERS).map(({ id, plateParticles }) => {
  const timings = [];
  for (let run = 0; run < runs; run++) {
    let seed = 23521 + run;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const positions = scatterGrains(allocated, random);
    const settings = { random, count: plateParticles };
    for (let i = 0; i < warmupSteps; i++) stepGrains(positions, mode, settings);
    const start = performance.now();
    for (let i = 0; i < steps; i++) stepGrains(positions, mode, settings);
    timings.push((performance.now() - start) / steps);
  }
  timings.sort((a, b) => a - b);
  return { id, grains: plateParticles, medianMsPerStep: Number(timings[(runs - 1) / 2].toFixed(3)) };
});
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch, runs, warmupSteps, steps, results }, null, 2));
