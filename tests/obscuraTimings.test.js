const assert = require("node:assert/strict");
const test = require("node:test");

const { passDurations, smoothTimings } = require("../lib/obscura/timings");

test("timestamp pairs become milliseconds per pass, a pass's several encoder passes summed", () => {
  // Nanoseconds: gbuffer 1.5 ms, bloom 0.25 ms + 0.5 ms, output 2 ms.
  const ticks = new BigInt64Array([
    1000000n, 2500000n,
    3000000n, 3250000n,
    4000000n, 4500000n,
    5000000n, 7000000n,
  ]);
  const durations = passDurations(["gbuffer", "bloom", "bloom", "output"], ticks);
  assert.deepEqual(durations, { gbuffer: 1.5, bloom: 0.75, output: 2, total: 4.25 });
});

test("a pair the GPU did not write, or wrote backwards, counts nothing", () => {
  const ticks = new BigInt64Array([0n, 0n, 9000000n, 8000000n, 1000000n, 2000000n]);
  assert.deepEqual(passDurations(["shadow", "lighting", "taa"], ticks), { shadow: 0, lighting: 0, taa: 1, total: 1 });
});

test("timings settle toward each frame's and keep a pass that skipped a frame", () => {
  const first = smoothTimings(null, { gbuffer: 2, shadow: 4, total: 6 });
  assert.deepEqual(first, { gbuffer: 2, shadow: 4, total: 6 });
  const second = smoothTimings(first, { gbuffer: 4, total: 4 }, 0.25);
  assert.deepEqual(second, { gbuffer: 2.5, shadow: 4, total: 5.5 });
});
