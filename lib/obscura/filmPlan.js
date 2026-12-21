// How the long exposure (shaders/film.js) spends its time: how many pixels
// are exposed each frame, when it has gathered enough, and where the camera
// looks from within its lens. Pure, so it is checked in node.

const MAX_STRIDE = 4;
// Milliseconds a frame may take before fewer pixels are exposed, and under
// which more are tried. Between them the pace holds.
const SLOW_MS = 27;
const QUICK_MS = 19;
// Frames averaged before each decision.
const WINDOW = 10;

// One pixel in stride x stride each frame, wide apart from one frame to the
// next: 7 shares no factor with 1, 4, 9 or 16.
const exposedCell = (frame, stride) => (frame * 7) % (stride * stride);

// The pace, frame by frame. It starts at the fewest pixels and exposes more
// while frames stay quick; a stride that proved slow is not tried again
// until reset().
function createPace({ stride = MAX_STRIDE } = {}) {
  let current = stride;
  let floor = 1;
  let sum = 0;
  let count = 0;
  return {
    get stride() {
      return current;
    },
    // ms: how long the last frame took. Returns the stride for the next.
    next(ms) {
      if (!(ms > 0) || ms > 1000) return current;
      sum += ms;
      count += 1;
      if (count < WINDOW) return current;
      const mean = sum / count;
      sum = 0;
      count = 0;
      if (mean > SLOW_MS && current < MAX_STRIDE) {
        current += 1;
        floor = current;
      } else if (mean < QUICK_MS && current > floor) {
        current -= 1;
      }
      return current;
    },
    reset() {
      floor = 1;
      sum = 0;
      count = 0;
    },
  };
}

// The generalised golden ratio in four dimensions (Roberts 2018): point i of
// a sequence that fills the unit hypercube evenly from any start and at any
// stride, so a pixel exposed every sixteenth frame still sees all of its
// own area and all of the lens.
const PHI = 1.1673039782614187;
const ALPHA = [1, 2, 3, 4].map((k) => PHI ** -k);
const quasi4 = (i) => ALPHA.map((a) => (0.5 + a * (i % 65536)) % 1);

// Clip-space jitter over one pixel, and a point on the unit disc.
function exposurePoint(i, width, height) {
  const [x, y, u, v] = quasi4(i);
  const radius = Math.sqrt(u);
  const angle = 2 * Math.PI * v;
  return {
    jitter: [((x - 0.5) * 2) / width, ((y - 0.5) * 2) / height],
    lens: [radius * Math.cos(angle), radius * Math.sin(angle)],
  };
}

// A thin lens focused at `focus` metres, looking from (x, y) metres off its
// centre: what to add to a projection's m[8] and m[9] so the plane in focus
// stays where it was.
const lensShear = (projection, [x, y], focus) => [(-projection[0] * x) / focus, (-projection[5] * y) / focus];

module.exports = { MAX_STRIDE, QUICK_MS, SLOW_MS, WINDOW, createPace, exposedCell, exposurePoint, lensShear, quasi4 };
