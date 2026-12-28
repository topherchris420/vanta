// The path light takes past a black hole that does not turn.
//
// With u = (Schwarzschild radius) / r, a ray in its own plane obeys
//
//   d2u/dphi2 = 1.5 u^2 - u
//
// which is Newton's straight line (the -u) and Einstein's correction (the
// rest). Everything the picture shows, the shadow, the arch over it, the ring
// round it, follows from stepping that one line. Nothing is placed by hand.
//
// The same steps are written twice: here, where tests/blackHole.test.js holds
// them to the known answers, and as the GLSL below that draws every pixel.
const disk = require("./disk.json");

const RS = disk.schwarzschildRadius;

// Rays closer than this wind in and never leave.
const CRITICAL_IMPACT = (Math.sqrt(27) / 2) * RS;
// The innermost stable circular orbit. Inside it gas simply falls.
const INNERMOST_ORBIT = 3 * RS;
const PHOTON_SPHERE = 1.5 * RS;

const pull = (u) => u * (1.5 * u - 1);

// A ray leaving a still camera at distance `r`, at `angle` from the direction
// of the hole.
const launch = (r, angle) => {
  const u = RS / r;
  return { u, v: (u * Math.sqrt(1 - u)) / Math.tan(angle) };
};

// How far wide of the hole the ray would pass if it were not bent. Constant
// along the ray.
const impact = ({ u, v }) => RS / Math.sqrt(v * v + u * u * (1 - u));

// One fourth-order Runge-Kutta-Nystrom step.
const advance = ({ u, v }, h) => {
  const a = pull(u);
  const b = pull(u + 0.5 * h * v + 0.125 * h * h * a);
  const c = pull(u + h * v + 0.5 * h * h * b);
  return {
    u: u + h * v + (h * h * (a + 2 * b)) / 6,
    v: v + (h * (a + 4 * b + c)) / 6,
  };
};

// Follows one ray until it falls in or gets away. `turned` is the angle swept
// round the hole, measured from the camera.
const follow = (r, angle, h = 0.1, limit = 400) => {
  let ray = launch(r, angle);
  for (let step = 1; step <= limit; step += 1) {
    const last = ray;
    ray = advance(ray, h);
    if (ray.u >= 1) return { captured: true, turned: step * h };
    if (ray.u <= 0) {
      return { captured: false, turned: (step - 1) * h + (h * last.u) / (last.u - ray.u) };
    }
  }
  return { captured: null, turned: limit * h };
};

// Where the edge of the shadow stands for a still camera at distance `r`.
const shadowAngle = (r) => Math.asin((CRITICAL_IMPACT / r) * Math.sqrt(1 - RS / r));

// How much bluer (above one) or redder the gas at radius `r` looks. `lean` is
// how far the ray's plane lies along the disk: one where the gas comes straight
// at the camera, minus one where it leaves.
const shift = (r, b, lean) =>
  Math.sqrt(1 - (1.5 * RS) / r) / (1 - Math.sqrt(RS / 2 / r ** 3) * b * lean);

const f = (value) => Number(value).toFixed(6);

const GEODESIC_GLSL = /* glsl */ `
  const float RS = ${f(RS)};
  const float CRITICAL_IMPACT = ${f(CRITICAL_IMPACT)};

  float pull(float u) { return u * (1.5 * u - 1.0); }

  void advance(inout float u, inout float v, float h) {
    float a = pull(u);
    float b = pull(u + 0.5 * h * v + 0.125 * h * h * a);
    float c = pull(u + h * v + 0.5 * h * h * b);
    u += h * v + h * h * (a + 2.0 * b) / 6.0;
    v += h * (a + 4.0 * b + c) / 6.0;
  }

  float shift(float r, float b, float lean) {
    return sqrt(max(0.0, 1.0 - 1.5 * RS / r)) / (1.0 - sqrt(0.5 * RS / (r * r * r)) * b * lean);
  }
`;

module.exports = {
  CRITICAL_IMPACT, GEODESIC_GLSL, INNERMOST_ORBIT, PHOTON_SPHERE, RS,
  advance, follow, impact, launch, shadowAngle, shift,
};
