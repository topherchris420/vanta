// Offline horizon for the Studio. Run with node scripts/renderStudioRange.cjs.
// Scan a cylindrical height field from the lake outwards. Each new high point
// exposes a strip of mountainside. Keep steep faces in shadow and catch snow
// on high shelves. The shader adds the discs, water and village lights.
const sharp = require("sharp");
const path = require("node:path");
const { sunDirection, panoramaYaw } = require("../lib/studio/daylight");
const { sin, cos, exp, PI, hypot, floor, min, max } = Math;
const TAU = 2 * PI;
const width = 4096, height = 768, scale = width / TAU;
const pixels = Buffer.alloc(width * height * 4);
const clamp = x => min(1, max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

let seed = 427;
function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const grid = Float32Array.from({ length: 512 * 512 }, rand);
const sample = (x, z) => grid[(x & 511) + ((z & 511) << 9)];
function noise(x, z) {
  const i = floor(x), j = floor(z);
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  return mix(mix(sample(i,j), sample(i+1,j), u), mix(sample(i,j+1), sample(i+1,j+1), u), v);
}

function pixel(x, y, color, alpha = 255) {
  const i = 4 * ((height - 1 - y) * width + x);
  for (let c = 0; c < 3; c++) pixels[i+c] = min(255, max(0, Math.round(color[c])));
  pixels[i+3] = alpha;
}
const blend = (a,b,t) => a.map((v,i) => mix(v,b[i],t));
const bearing = x => (x + .5) / scale - panoramaYaw;
const lightAngle = Math.atan2(sunDirection[2], sunDirection[0]);
const halo = a => exp(4 * (cos(a - lightAngle) - 1));

// Long, thin banks of cloud. Sample along a circle to close the azimuth seam.
function sky(x) {
  const a = bearing(x), s = sin(a), c = cos(a);
  for (let y = 0; y < height; y++) {
    const h = (y + .5) / scale;
    const glow = halo(a) * exp(-3 * Math.abs(h - .15));
    let color = blend([255,211,167], [125,167,195], smooth(.04,.47,h));
    color = blend(color, [67,108,150], smooth(.4,1.16,h));
    color = blend(color, [255,226,182], glow * .8);
    let cloud = 0, freq = 4, amplitude = .54;
    const warp = .038 * noise(5*s,5*c);
    for (let k = 0; k < 7; k++) {
      cloud += amplitude * noise(freq*c, freq*(s + (h + warp)*4.7));
      freq *= 2.03;
      amplitude *= .51;
    }
    const edge = smooth(.46,.77,cloud) * (1-smooth(.3,.95,h));
    const vapor = blend([246,199,177],[255,246,229],smooth(.5,.7,cloud));
    pixel(x,y,blend(color, vapor, edge * (.38 + .42*glow)));
  }
}

// Reserve saddles on the two actual light bearings. The sun and moon rise
// through the valley, instead of shining through rock.
const moon = Math.atan2(-1, -.234);
function relief(a) {
  const gap = min(1 - cos(a - lightAngle), 1 - cos(a - moon));
  const x = cos(a), y = sin(a);
  const mass = .30 + .85*noise(x*5,y*5) + .14*noise(17*x,17*y);
  return mix(.26,mass,smooth(0,.011,gap)) * (.69+.33*noise(x*11,y*11)+.28*noise(x*31,y*31));
}

function crag(x, z) {
  let amplitude = .47, f = 1.8, sum = 0;
  for (let i = 0; i < 8; i++) {
    const ridge = 1 - Math.abs(noise(x*f, z*f) * 2 - 1);
    sum += amplitude * ridge * ridge;
    const u = .8*x + .6*z;
    z = .8*z - .6*x;
    x = u;
    f *= 2.06;
    amplitude *= .54;
  }
  return sum;
}

function range() {
  const horizon = new Uint16Array(width);
  const previous = new Float32Array(width);
  const row = new Float32Array(width);
  const angles = Float64Array.from(row, (_,x) => bearing(x));
  const gains = angles.map(relief);
  const east = angles.map(cos), south = angles.map(sin);
  // Horizontal distances in kilometres. Increase sample spacing with depth.
  for (let r = .65; r < 15; r *= 1.002) {
    const high = smooth(3,8,r);
    for (let x = 0; x < width; x++) {
      const u = east[x] * r, v = south[x] * r;
      const spine = 8.5 + 2*noise(2*east[x],2*south[x]);
      const crest = max(0, 1 - Math.abs(r-spine) * .29);
      const rise = .067 * max(0,1 - Math.abs(r-2.5)*.8) + .112 * max(0,1 - Math.abs(r-5)*.6)
                 + .262 * crest + .21*smooth(10,14,r);
      const stone = crag(u*.31 + .22*noise(u, v)+14, v*.31+41);
      row[x] = max(0, rise * (.23 + stone*.88) * mix(.72 + .44*noise(u,v),gains[x],high) +
        (.004 * noise(u*46,v*46) + .0025 * rand())*(1-high));
    }
    for (let x = 0; x < width; x++) {
      const h = row[x], top = Math.round(scale * Math.atan(h));
      if (top <= horizon[x]) continue;
      const along = (h - previous[x]) / .002 + h;
      const across = (row[(x+1)%width] - row[(x+width-1)%width]) * scale / 2;
      const slope = hypot(along, across, 1);
      const a = angles[x], az = lightAngle - a;
      // Grazing light on the outcrops, diffuse sky in the gullies.
      const sun = clamp((.15 - along * cos(az) - across * sin(az)) / slope);
      const side = clamp((.76 - .38*across) / slope);
      const stone = blend([34,45,69],[215,163,108],sun*.7+side*.3);
      const snow = blend([100,132,170],[255,228,194],clamp(.83*side + sun));
      const ice = smooth(.116,.181, h*.68 + .13/slope - .008*rand());
      const fir = blend([19,43,43],[106,117,68], sun*.84+rand()*.16);
      let color = blend(fir,blend(stone,snow,ice),smooth(.42,.86,h*r));
      const mist = 1-exp(-r*.041 - .67*exp(-h*39) - .10*halo(a));
      const air = blend([132,168,201],[250,187,135],halo(a)*exp(-8*h));
      color = blend(color,air,mist);
      for (let y = horizon[x]; y < top; y++) pixel(x,y,color,128);
      horizon[x] = top;
    }
    previous.set(row);
  }
}

for (let x = 0; x < width; x++) sky(x);
range();
sharp(pixels, { raw: {width, height, channels:4} })
  .webp({ quality:94, effort:5, alphaQuality:100 })
  .toFile(path.join(__dirname,"../public/materials/studio/alpine-lake.webp"))
  .catch(error => { console.error(error); process.exitCode = 1; });
