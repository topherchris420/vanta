// The sky over the boat deck, worked out from where and when the ship was:
// the North Atlantic at 41°44'N 49°57'W, 11:40 p.m. ship's time on
// 14 April 1912, the ship heading 266° true. A clear, moonless night (the
// Moon was a waning crescent below the horizon), flat calm, no wind but the
// ship's own way.
//
// Pure: everything the sky shader needs is computed here, in node, and
// written into the WGSL as constants (lib/titanic/sky.js). The world frame is
// the set's: +y up, the bow toward -z, the port side at x = 0.

const DEG = Math.PI / 180;

const SHIP = {
  latitude: 41.73,
  longitude: -49.95,
  // Degrees true. The British inquiry gives S 86° W for the last course.
  heading: 266,
  // Ship's time was kept near local apparent time, reset at noon; this is the
  // mean solar time at the ship's meridian.
  localTime: { year: 1912, month: 4, day: 14, hours: 23, minutes: 40 },
  // The boat deck stands this far above the sea (the set's waterline).
  eyeAboveSea: 17.2 + 1.63,
};

// Days since the J2000.0 epoch (2000 January 1, 12:00 UT).
const julianDays2000 = (date) => (date.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;

// Universal time of a local mean time at a longitude (east positive).
function universalTime({ year, month, day, hours, minutes }, longitude) {
  const local = Date.UTC(year, month - 1, day, hours, minutes, 0);
  return new Date(local - (longitude / 15) * 3600000);
}

// Greenwich mean sidereal time in degrees (IAU 1982, enough for a sky drawn
// to a fraction of a degree).
function greenwichSidereal(date) {
  const d = julianDays2000(date);
  const t = d / 36525;
  const gmst = 280.46061837 + 360.98564736629 * d + 0.000387933 * t * t - (t * t * t) / 38710000;
  return ((gmst % 360) + 360) % 360;
}

const localSidereal = (date, longitude) => (((greenwichSidereal(date) + longitude) % 360) + 360) % 360;

const normalize = (v) => {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
};
const add = (a, b) => a.map((c, i) => c + b[i]);
const scale = (a, k) => a.map((c) => c * k);
const dot = (a, b) => a.reduce((sum, c, i) => sum + c * b[i], 0);

// North, east and up in the set's frame, for a ship heading `heading`
// degrees true with its bow toward -z (starboard toward +x).
function compass(heading = SHIP.heading) {
  const h = heading * DEG;
  const forward = [0, 0, -1];
  const starboard = [1, 0, 0];
  const north = normalize(add(scale(forward, Math.cos(h)), scale(starboard, -Math.sin(h))));
  const east = normalize(add(scale(forward, Math.sin(h)), scale(starboard, Math.cos(h))));
  return { north, east, up: [0, 1, 0] };
}

// The celestial pole, the equator's highest point on the meridian, and the
// east point, in the set's frame: the basis that turns (hour angle,
// declination) into a direction.
function celestialFrame(latitude = SHIP.latitude, heading = SHIP.heading) {
  const { north, east, up } = compass(heading);
  const phi = latitude * DEG;
  const pole = add(scale(north, Math.cos(phi)), scale(up, Math.sin(phi)));
  const meridian = add(scale(north, -Math.sin(phi)), scale(up, Math.cos(phi)));
  return { pole, meridian, east };
}

// A star at right ascension `ra` and declination `dec` (degrees), seen at
// local sidereal time `lst` (degrees), as a direction in the set's frame.
function equatorialToWorld(ra, dec, lst, frame = celestialFrame()) {
  const hourAngle = (lst - ra) * DEG;
  const d = dec * DEG;
  const across = add(scale(frame.meridian, Math.cos(hourAngle)), scale(frame.east, -Math.sin(hourAngle)));
  return normalize(add(scale(frame.pole, Math.sin(d)), scale(across, Math.cos(d))));
}

const altitudeOf = (direction) => Math.asin(Math.max(-1, Math.min(1, direction[1])));

// The north galactic pole and the galactic centre (J2000; precession since
// 1912 moves them about a degree and a half, less than the band is wide).
const GALACTIC_POLE = { ra: 192.85948, dec: 27.12825 };
const GALACTIC_CENTRE = { ra: 266.40499, dec: -28.93617 };

// Illuminance of a star of visual magnitude m at the top of the atmosphere:
// magnitude 0 gives 2.54 microlux.
const starIlluminance = (magnitude) => 2.54e-6 * 10 ** (-0.4 * magnitude);

// Air mass through the atmosphere at an altitude (radians), Kasten & Young.
function airMass(altitude) {
  const degrees = Math.max(altitude / DEG, -1);
  return 1 / (Math.sin(Math.max(altitude, -0.0175)) + 0.50572 * (degrees + 6.07995) ** -1.6364);
}

// Visual extinction at sea level on a clear, dry, cold night, magnitudes per
// air mass.
const EXTINCTION = 0.2;

// Luminance of a dark sky of `mag` magnitudes per square arcsecond, nits.
const skyLuminance = (mag) => 10.8e4 * 10 ** (-0.4 * mag);

// The natural night sky at the zenith far from any town: about 21.8 mag per
// square arcsecond, airglow and faint stars together.
const ZENITH_NITS = skyLuminance(21.8);
// The Milky Way at its brightest in this part of the sky, as seen far from
// land: about 20.6 mag per square arcsecond.
const MILKY_WAY_NITS = skyLuminance(20.6) - ZENITH_NITS;

// The van Rhijn factor: airglow comes from a shell about 90 km up, so a line
// of sight near the horizon crosses more of it.
function vanRhijn(altitude, shell = 90, radius = 6371) {
  const z = Math.PI / 2 - Math.max(altitude, 0);
  const s = (radius / (radius + shell)) * Math.sin(z);
  return 1 / Math.sqrt(1 - s * s);
}

// How far below level the sea's horizon lies from a height h (metres), with
// ordinary refraction: 1.76 minutes of arc times the root of the height.
const horizonDip = (height = SHIP.eyeAboveSea) => (1.76 / 60) * DEG * Math.sqrt(height);

// Fresnel reflectance of light meeting water (n = 1.333) at incidence
// cosine `cosI`, unpolarised.
function fresnelWater(cosI, n = 1.333) {
  const c = Math.max(0, Math.min(1, cosI));
  const sinT = Math.sqrt(Math.max(0, 1 - c * c)) / n;
  if (sinT >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT * sinT);
  const rs = (c - n * cosT) / (c + n * cosT);
  const rp = (n * c - cosT) / (n * c + cosT);
  return 0.5 * (rs * rs + rp * rp);
}

// The colour of a black body at temperature T, as linear Rec. 709 scaled to
// unit luminance: the Planckian locus in CIE 1931 xy (Kim et al. 2002), then
// XYZ at Y = 1, then the sRGB primaries.
function blackbody(temperature) {
  const t = Math.max(1667, Math.min(25000, temperature));
  const x = t <= 4000
    ? -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.17991
    : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.24039;
  let y;
  if (t <= 2222) y = -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683;
  else if (t <= 4000) y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  else y = 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y;
  const Z = (1 - x - y) / y;
  const rgb = [
    3.2404542 * X - 1.5371385 - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 + 0.041556 * Z,
    0.0556434 * X - 0.2040259 + 1.0572252 * Z,
  ].map((c) => Math.max(0, c));
  const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return rgb.map((c) => c / lum);
}

// Everything the night sky shader is built from, at the ship's moment.
function nightSky({ ship = SHIP } = {}) {
  const ut = universalTime(ship.localTime, ship.longitude);
  const lst = localSidereal(ut, ship.longitude);
  const frame = celestialFrame(ship.latitude, ship.heading);
  return {
    universalTime: ut,
    localSiderealDegrees: lst,
    frame,
    galacticPole: equatorialToWorld(GALACTIC_POLE.ra, GALACTIC_POLE.dec, lst, frame),
    galacticCentre: equatorialToWorld(GALACTIC_CENTRE.ra, GALACTIC_CENTRE.dec, lst, frame),
    // In the shader, directions are turned back into right ascension and
    // declination, so it needs the pole frame and the sidereal time.
    zenithNits: ZENITH_NITS,
    milkyWayNits: MILKY_WAY_NITS,
    extinction: EXTINCTION,
    horizonDip: horizonDip(ship.eyeAboveSea),
    // Stars down to magnitude 7.5; brighter stars are rarer by about
    // 10^0.49 a magnitude, as the counts of the real sky go.
    faintest: 7.5,
    countSlope: 0.49,
    starsToFaintest: 8768 * 10 ** (0.49 * (7.5 - 6)),
  };
}

module.exports = {
  DEG,
  EXTINCTION,
  GALACTIC_CENTRE,
  GALACTIC_POLE,
  MILKY_WAY_NITS,
  SHIP,
  ZENITH_NITS,
  airMass,
  altitudeOf,
  blackbody,
  celestialFrame,
  compass,
  dot,
  equatorialToWorld,
  fresnelWater,
  greenwichSidereal,
  horizonDip,
  localSidereal,
  nightSky,
  skyLuminance,
  starIlluminance,
  universalTime,
  vanRhijn,
};
