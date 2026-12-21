const assert = require("node:assert/strict");
const test = require("node:test");

const { HISTOGRAM, adaptEv, binOf, ev100FromLuminance, exposureStep, luminanceOfBin, meterWeight, trimmedMean } = require("../lib/obscura/metering");

const near = (actual, expected, tolerance, what) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

test("a luminance lands in the bin whose centre is within half a bin of it", () => {
  // Bins 1 to 255 span the range: 254 steps between their centres.
  const step = (HISTOGRAM.maxLog2 - HISTOGRAM.minLog2) / (HISTOGRAM.bins - 2);
  for (const luminance of [0.002, 0.05, 1, 37, 900, 35000]) {
    const bin = binOf(luminance);
    assert.ok(bin >= 1 && bin < HISTOGRAM.bins, `bin ${bin} for ${luminance}`);
    near(Math.log2(luminanceOfBin(bin)), Math.log2(luminance), step / 2 + 1e-9, `bin centre for ${luminance}`);
  }
});

test("black and anything below the floor go to bin 0; the brightest are held in the last bin", () => {
  assert.equal(binOf(0), 0);
  assert.equal(binOf(2 ** (HISTOGRAM.minLog2 - 1)), 0);
  assert.equal(binOf(-1), 0);
  assert.equal(binOf(2 ** (HISTOGRAM.maxLog2 + 4)), HISTOGRAM.bins - 1);
});

test("the trimmed mean of a picture of one luminance is that luminance", () => {
  const histogram = new Array(HISTOGRAM.bins).fill(0);
  histogram[binOf(12)] = 5000;
  near(Math.log2(trimmedMean(histogram)), Math.log2(luminanceOfBin(binOf(12))), 1e-9, "one-bin mean");
});

test("the trimmed mean leaves out the brightest few per cent: a sunlit window does not darken the room", () => {
  const histogram = new Array(HISTOGRAM.bins).fill(0);
  histogram[binOf(10)] = 970;
  histogram[binOf(1e5)] = 30;
  near(Math.log2(trimmedMean(histogram)), Math.log2(luminanceOfBin(binOf(10))), 1e-9, "window left out");
  // A geometric mean without the trim would sit far above.
  const untrimmed = 2 ** ((970 * Math.log2(10) + 30 * Math.log2(1e5)) / 1000);
  assert.ok(untrimmed > 13, "the untrimmed mean would be pulled up");
});

test("the trimmed mean leaves out the darkest few per cent and ignores black", () => {
  const histogram = new Array(HISTOGRAM.bins).fill(0);
  histogram[0] = 400;
  histogram[binOf(0.004)] = 30;
  histogram[binOf(50)] = 970;
  near(Math.log2(trimmedMean(histogram)), Math.log2(luminanceOfBin(binOf(50))), 1e-9, "shadows left out");
});

test("an empty histogram meters nothing", () => {
  assert.equal(trimmedMean(new Array(HISTOGRAM.bins).fill(0)), null);
});

test("EV100 follows the reflected-light meter equation (K = 12.5)", () => {
  near(ev100FromLuminance(0.125), 0, 1e-12, "EV 0");
  near(ev100FromLuminance(0.125 * 2 ** 9), 9, 1e-12, "EV 9");
  near(ev100FromLuminance(1), 3, 1e-12, "1 nit");
});

test("the eye follows a brighter scene faster than a darker one", () => {
  const up = adaptEv(8, 10, 0.1) - 8;
  const down = 10 - adaptEv(10, 8, 0.1);
  assert.ok(up > 0 && down > 0 && up > down * 2, `brightening ${up} vs darkening ${down}`);
});

test("adaptation is frame-rate independent and settles instantly on request", () => {
  const whole = adaptEv(6, 9, 0.2);
  const halves = adaptEv(adaptEv(6, 9, 0.1), 9, 0.1);
  near(whole, halves, 1e-12, "two half frames move as far as one whole frame");
  assert.equal(adaptEv(6, 9, 0.016, { instant: true }), 9);
  assert.equal(adaptEv(Number.NaN, 9, 0.016), 9);
  assert.equal(adaptEv(6, 9, Number.POSITIVE_INFINITY), 9);
});

test("a frame drawn on demand (reduced motion) exposes at once; a living frame adapts by its dt", () => {
  assert.equal(exposureStep(6, 9, { dt: 0.016, still: true }), 9);
  assert.equal(exposureStep(6, 9, { dt: 0.2 }), adaptEv(6, 9, 0.2));
  assert.equal(exposureStep(6, 9, {}), adaptEv(6, 9, 1 / 60));
  assert.equal(exposureStep(null, 9, { dt: 0.016 }), 9, "the first reading is taken as it is");
});

test("the meter weighs the centre of the frame most and still counts the edges", () => {
  const centre = meterWeight(0.5, 0.5);
  const corner = meterWeight(0, 0);
  assert.ok(centre > corner * 2, `centre ${centre} vs corner ${corner}`);
  assert.ok(corner > 0.1, "the edges still count");
  assert.ok(meterWeight(0.5, 0.56) > meterWeight(0.5, 0.44), "the lower half (v down) counts a little more");
});

test("percentileLuminance of a black picture is null", () => {
  const { percentileLuminance } = require("../lib/obscura/metering");
  const counts = new Uint32Array(HISTOGRAM.bins);
  counts[0] = 1000;
  assert.equal(percentileLuminance(counts, 0.97), null);
});

test("percentileLuminance at 0.97 passes over a bulb filling one per cent of the frame", () => {
  const { percentileLuminance } = require("../lib/obscura/metering");
  const counts = new Uint32Array(HISTOGRAM.bins);
  counts[binOf(1)] = 99;
  counts[binOf(1000)] = 1;
  near(Math.log2(percentileLuminance(counts, 0.97)), 0, 0.12, "log2 nits at 0.97");
  near(Math.log2(percentileLuminance(counts, 0.995)), Math.log2(1000), 0.12, "log2 nits at 0.995");
});
