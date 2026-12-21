// Glare: the light the eye's own optics scatter around a bright point, from
// the CIE's general glare spread function (CIE 135/1-6, Vos & van den Berg
// 1999). Lamps at night look surrounded by light because the cornea, lens
// and fundus spread a few per cent of what reaches them over degrees of the
// retina; a display cannot make the viewer's eye do that from a lamp shown
// at a hundredth of its luminance, so the picture carries it.
//
// The bloom chain (shaders/bloom.js) blurs the picture at octave scales:
// level i (i = 0 halves the picture) spreads light over about 2^(i+1)
// pixels. glareWeights() gives each level the share of a point's light the
// eye scatters into the matching ring of angles, so the chain's weighted
// sum approximates the spread function itself. What the viewer's own eye
// does from the screen is left to it: light within the innermost rings,
// and light a display can show (the engine spreads only what lies above
// the display's white, bridge.glare().threshold in exposed units). Pure,
// so it is checked in node.

// Equivalent veiling luminance over illuminance at the eye (per steradian)
// at `theta` degrees from a point source; `age` in years; `pigmentation`
// 0 for very dark eyes, 0.5 brown, 1 pale blue.
function glareSpread(theta, age = 30, pigmentation = 0.5) {
  const t = Math.max(theta, 1e-4);
  const a4 = (age / 70) ** 4;
  const core = 9.2e6 / (1 + (t / 0.0046) ** 2) ** 1.5 + 1.5e5 / (1 + (t / 0.045) ** 2) ** 1.5;
  const wide = 400 / (1 + (t / 0.1) ** 2) + 3e-8 * t * t;
  const pigment = pigmentation * (1300 / (1 + (t / 0.1) ** 2) ** 1.5 + 0.8 / (1 + (t / 0.1) ** 2) ** 0.5);
  return (1 - 0.08 * a4) * core + (1 + 1.6 * a4) * (wide + pigment) + 2.5e-3 * pigmentation;
}

const RAD = Math.PI / 180;

// The share of a point's light the eye scatters between `from` and `to`
// degrees from it.
function glareBetween(from, to, age, pigmentation, steps = 400) {
  let sum = 0;
  const lo = Math.log(Math.max(from, 1e-4));
  const hi = Math.log(Math.max(to, from * 1.0001));
  const d = (hi - lo) / steps;
  for (let i = 0; i < steps; i += 1) {
    const theta = Math.exp(lo + (i + 0.5) * d);
    // dOmega = 2 pi sin(theta) dtheta; theta dlog(theta) = dtheta.
    sum += glareSpread(theta, age, pigmentation) * 2 * Math.PI * Math.sin(theta * RAD) * theta * RAD * d;
  }
  return sum;
}

// Weights for `levels` bloom levels at `pixelAngle` degrees per pixel. Level
// i takes the ring from 2^i to 2^(i+1) pixels; rings inside `keep` pixels
// get nothing. The chain cannot spread light further than its widest level
// reaches, so what the eye scatters beyond that is left out, as if it fell
// outside the frame (it is neither taken from the sharp picture nor added).
// `share` is how much of it the picture carries: 1 as the eye on deck has
// it, less for a photograph (a lens scatters less than an eye does).
function glareWeights(pixelAngle, levels, { age = 30, pigmentation = 0.5, keep = 2, share = 1 } = {}) {
  const weights = [];
  for (let i = 0; i < levels; i += 1) {
    const inner = Math.max(2 ** i, keep) * pixelAngle;
    const outer = 2 ** (i + 1) * pixelAngle;
    weights.push(outer > inner ? share * glareBetween(inner, outer, age, pigmentation) : 0);
  }
  return { weights, total: weights.reduce((a, b) => a + b, 0) };
}

module.exports = { glareBetween, glareSpread, glareWeights };
