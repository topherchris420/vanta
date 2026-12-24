// Where the colours come from. Nothing here is a picked swatch except the five
// enamels themselves: the lamp is a black body, the brass is its measured
// optical constants, and the glass is a scattering layer that has to give back
// as much light as it is given.

// Colour matching functions as sums of Gaussian lobes (Wyman, Sloan and
// Shirley 2013), in nanometres.
const lobe = (x, middle, below, above) => Math.exp(-0.5 * ((x - middle) * (x < middle ? below : above)) ** 2);
const observer = (nm) => [
  1.056 * lobe(nm, 599.8, 0.0264, 0.0323) + 0.362 * lobe(nm, 442, 0.0624, 0.0374) - 0.065 * lobe(nm, 501.1, 0.049, 0.0382),
  0.821 * lobe(nm, 568.8, 0.0213, 0.0247) + 0.286 * lobe(nm, 530.9, 0.0613, 0.0322),
  1.217 * lobe(nm, 437, 0.0845, 0.0278) + 0.681 * lobe(nm, 459, 0.0385, 0.0725),
];

const XYZ_TO_RGB = [
  [3.2406, -1.5372, -0.4986],
  [-0.9689, 1.8758, 0.0415],
  [0.0557, -0.204, 1.057],
];

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Planck's law, seen by that observer, as linear RGB of luminance one.
const blackBody = (kelvin) => {
  const xyz = [0, 0, 0];
  for (let nm = 380; nm <= 780; nm += 5) {
    const metres = nm * 1e-9;
    const power = 1e-14 / (metres ** 5 * (Math.exp(0.014387769 / (metres * kelvin)) - 1));
    observer(nm).forEach((weight, i) => { xyz[i] += weight * power; });
  }
  const rgb = XYZ_TO_RGB.map((row) => Math.max(0, row.reduce((sum, k, i) => sum + k * xyz[i], 0)));
  const level = luminance(rgb);
  return rgb.map((channel) => channel / level);
};

// The fittings are gilded brass, so what you see is gold: its refractive index
// and extinction near 650, 550 and 450 nm (Johnson and Christy, 1972).
const GILT_N = [0.166, 0.43, 1.5];
const GILT_K = [3.15, 2.455, 1.88];

// Fresnel reflectance of a conductor for unpolarised light, exactly.
const conductor = (cosine, n, k) => {
  const c2 = cosine * cosine;
  const s2 = 1 - c2;
  const t0 = n * n - k * k - s2;
  const both = Math.sqrt(t0 * t0 + 4 * n * n * k * k);
  const t1 = both + c2;
  const a = Math.sqrt(Math.max(0, 0.5 * (both + t0)));
  const t2 = 2 * a * cosine;
  const rs = (t1 - t2) / (t1 + t2);
  const t3 = c2 * both + s2 * s2;
  const t4 = t2 * s2;
  return 0.5 * (rs + (rs * (t3 - t4)) / (t3 + t4));
};

// Kubelka and Munk, 1931: two streams of light through a layer that scatters S
// and absorbs K of each per metre. Returns what comes back and what gets
// through, for light arriving from either side.
const layer = (absorb, scatter, thickness) => {
  if (absorb <= 0) {
    const depth = scatter * thickness;
    return { reflect: depth / (1 + depth), transmit: 1 / (1 + depth) };
  }
  const a = 1 + absorb / scatter;
  const b = Math.sqrt(a * a - 1);
  const x = b * scatter * thickness;
  const under = a * Math.sinh(x) + b * Math.cosh(x);
  return { reflect: Math.sinh(x) / under, transmit: b / under };
};

// White opal scatters light about once a millimetre, and loses next to none.
const OPAL = { absorb: 3, scatter: 1000 };
// The colour is a skin of clear glass over it, half a millimetre thick. This
// is how cased glass is made, and it is why a coloured lamp is one colour by
// day and a paler one lit: what you see by day has been through the colour
// twice, there and back, and the lamp's own light only once.
const CASING = 0.0005;

// The enamel of a note as glass: what the skin absorbs per metre, what a wall
// gives back to the room, lets through, and gives back to its own inside, and
// how hard its lamp has to burn for all five bells to be equally bright.
const createGlass = (enamel, thickness, lamp) => {
  const opal = layer(OPAL.absorb, OPAL.scatter, thickness);
  const once = enamel.map((channel) => Math.sqrt(0.012 + 0.988 * channel ** 1.3));
  const absorb = once.map((share) => -Math.log(share) / CASING);
  const reflect = once.map((share) => opal.reflect * share * share);
  const transmit = once.map((share) => opal.transmit * share);
  // Light bounces about inside the shell before it leaves.
  const seen = lamp.map((channel, i) => (channel * transmit[i]) / (1 - opal.reflect));
  return { absorb, reflect, transmit, lining: opal.reflect, trim: 1 / luminance(seen) };
};

// Irradiance from a glowing ball seen whole: the solid angle does the rest.
const irradianceFromBall = (radiance, radius, distance, cosine) =>
  Math.PI * radiance * (radius / distance) ** 2 * Math.max(0, cosine);

module.exports = { CASING, GILT_K, GILT_N, OPAL, blackBody, conductor, createGlass, irradianceFromBall, layer, luminance };
