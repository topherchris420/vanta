// Light in the units a photographer or a lighting designer would use:
// illuminance in lux, luminance in nits (cd/m²), intensity in candela, and a
// camera exposed in EV at ISO 100. The engine keeps every radiance value in
// nits, so the numbers on the page are the numbers in the room.

// Reflected-light meter calibration constant and the saturation-based
// sensitivity factor (ISO 12232), as photographic exposure defines them.
const METER_K = 12.5;
const SATURATION = 1.2;
const ISO = 100;

const ev100FromAverageLuminance = (luminance) => Math.log2((luminance * ISO) / METER_K);

// Scale from scene nits to the picture: the brightest luminance the exposure
// can hold without clipping maps to one.
const exposureFromEv100 = (ev) => 1 / (SATURATION * 2 ** ev);

const candelaFromLumens = (lumens, solidAngle = 4 * Math.PI) => lumens / solidAngle;

// The solid angle of a cone with this half angle.
const spotSolidAngle = (halfAngle) => 2 * Math.PI * (1 - Math.cos(halfAngle));

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// Illuminance of the solar beam above the atmosphere, in lux.
const SOLAR_ILLUMINANCE = 128000;

// The direct sun on a surface facing it, through a clear atmosphere.
// Air mass from Kasten & Young (1989); beam transmittance from the Linke
// turbidity model with Kasten's (1996) Rayleigh optical thickness. Colour
// from Rayleigh (λ^-4.05) and aerosol (Ångström, λ^-1.3) extinction at three
// wavelengths, normalised to unit luminance.
const sunIlluminance = (elevation, { turbidity = 3, aerosol = 0.04 } = {}) => {
  if (elevation <= 0) return { lux: 0, color: [1, 1, 1], airMass: Infinity };
  const degrees = (elevation * 180) / Math.PI;
  const airMass = 1 / (Math.sin(elevation) + 0.50572 * (degrees + 6.07995) ** -1.6364);
  const m = Math.min(airMass, 20);
  const rayleigh = 1 / (6.6296 + 1.7513 * m - 0.1202 * m * m + 0.0065 * m ** 3 - 0.00013 * m ** 4);
  const lux = SOLAR_ILLUMINANCE * Math.exp(-0.8662 * turbidity * m * rayleigh);
  const wavelengths = [0.68, 0.55, 0.44];
  const raw = wavelengths.map((l) => Math.exp(-airMass * (0.0088 * l ** -4.05 + aerosol * l ** -1.3)));
  const y = luminance(raw);
  return { lux, color: raw.map((value) => value / y), airMass };
};

module.exports = {
  METER_K,
  SATURATION,
  candelaFromLumens,
  ev100FromAverageLuminance,
  exposureFromEv100,
  luminance,
  spotSolidAngle,
  srgbToLinear,
  sunIlluminance,
};
