// Skin: how light spreads under it, and how it shines.
//
// The diffusion profile is d'Eon and Luebke's six-Gaussian fit to measured
// skin (GPU Gems 3, ch. 14): each Gaussian's variance in mm² and its share
// of the red, green and blue light. Red, least absorbed, travels furthest.
// The screen-space pass (shaders/skin.js) blurs skin's diffuse light with
// it in two separable passes (Jimenez et al. 2015).

const SKIN_PROFILE = [
  { variance: 0.0064, rgb: [0.233, 0.455, 0.649] },
  { variance: 0.0484, rgb: [0.1, 0.336, 0.344] },
  { variance: 0.187, rgb: [0.118, 0.198, 0.0] },
  { variance: 0.567, rgb: [0.113, 0.007, 0.007] },
  { variance: 1.99, rgb: [0.358, 0.004, 0.0] },
  { variance: 7.41, rgb: [0.078, 0.0, 0.0] },
];

// Skin's index of refraction, 1.4, as normal-incidence reflectance.
const SKIN_IOR_F0 = ((1.4 - 1) / (1.4 + 1)) ** 2;

// Two GGX lobes: most of the light on a tighter lobe than the surface's
// roughness, a little on a wider one (the oil and the skin under it).
const DUAL_LOBE = { near: 0.75, far: 1.3, mix: 0.15 };

// Abramowitz and Stegun 7.1.26 (error under 1.5e-7).
function erf(x) {
  const sign = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

// The share of one channel's light a 1-D slice of the profile puts
// between a and b millimetres.
function profileBetween(a, b, channel) {
  return SKIN_PROFILE.reduce((sum, { variance, rgb }) => {
    const s = Math.sqrt(2 * variance);
    return sum + rgb[channel] * 0.5 * (erf(b / s) - erf(a / s));
  }, 0);
}

// `samples` offsets across ±`range` mm, crowded toward the centre
// (offset = range·t·|t|), each weighted by the profile over its bin and
// normalised per channel. Packed as offset (mm), red, green, blue.
function skinKernel(samples = 17, range = 6) {
  const offsets = Array.from({ length: samples }, (_, i) => {
    const t = -1 + (2 * i) / (samples - 1);
    return range * t * Math.abs(t);
  });
  const edge = (i) => (i < 0 ? -range : i >= samples - 1 ? range : (offsets[i] + offsets[i + 1]) / 2);
  const out = new Float32Array(samples * 4);
  const totals = [0, 0, 0];
  offsets.forEach((offset, i) => {
    out[i * 4] = offset;
    for (let c = 0; c < 3; c += 1) {
      const w = profileBetween(edge(i - 1), edge(i), c);
      out[i * 4 + 1 + c] = w;
      totals[c] += w;
    }
  });
  for (let i = 0; i < samples; i += 1) {
    for (let c = 0; c < 3; c += 1) out[i * 4 + 1 + c] /= totals[c];
  }
  return out;
}

// The G-buffer's shading model: 0 lit, 1 unlit, 2 skin.
function shadingModel(material) {
  if (material.isMeshBasicMaterial === true) return 1;
  return material.userData?.skin === true ? 2 : 0;
}

module.exports = { DUAL_LOBE, SKIN_IOR_F0, SKIN_PROFILE, shadingModel, skinKernel };
