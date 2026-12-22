// The world outside the windows, drawn into one panorama in nits whenever the
// sun moves (passes/outdoors.js), and read by everything that looks past the
// room: the camera, the probes, the reflections, every traced path.
//
// The sky is the atmosphere's own answer (atmosphere.js). Under it two decks
// of cloud, lit by the sunlight that reaches their height, so they hold the
// colour of a sunset after the ground has lost it. Then the mountains, which
// arrive as geometry (scripts/bakeStudioTerrain.cjs), take the sun and the
// sky on every slope, and fade into the air between here and there.
//
// The panorama is a full turn across; up it, the root of the height above the
// horizon, so the far shore gets the texels and the zenith does without.
// Alpha is how much of a texel is land.
//
// OUTDOORS_SKY, below, is the skyRadiance() that reads it, and adds what is
// too small or too sharp to keep in a texture: the sun's disc, the moon in
// its phase, stars, and the lake.
const { CONSTANTS, FULLSCREEN } = require("./common");
const { COLUMN, MIE, RAYLEIGH } = require("../atmosphere");

const PANORAMA = { width: 6144, height: 768 };
// Metres above sea level the lake lies at.
const LAKE = 500;
// The haze's light is kept at this scale, to stay within a half float.
const GLOW_SCALE = 0.25;

const NOISE = /* wgsl */ `
fn cellHash(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(cellHash(i), cellHash(i + vec2f(1.0, 0.0)), u.x), mix(cellHash(i + vec2f(0.0, 1.0)), cellHash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
`;

const code = /* wgsl */ `
${CONSTANTS}
struct Outdoors {
  // xyz toward the sun (its true height, below the horizon too); w its height.
  sun: vec4f,
  // Lux on level ground from the sky; w: haze, times clean air's.
  skylight: vec4f,
  // The land's strip: how much of the sky it spans, its nearest distance in
  // km, the log of its range, the sun's clearance at full scale.
  land: vec4f,
  // x: the village's lamps, nits. y: how much of the sky the clouds cover.
  life: vec4f,
  // By height, 0 to ${COLUMN.top} m: the sunlight there, lux; the light
  // scattered round it, nits.
  sunlight: array<vec4f, ${COLUMN.levels}>,
  scattered: array<vec4f, ${COLUMN.levels}>,
}
@group(0) @binding(0) var<uniform> outdoors: Outdoors;
@group(0) @binding(1) var skyTable: texture_2d<f32>;
@group(0) @binding(2) var groundTex: texture_2d<f32>;
@group(0) @binding(3) var reliefTex: texture_2d<f32>;
@group(0) @binding(4) var clampSampler: sampler;
${FULLSCREEN}
${NOISE}

const RAYLEIGH = vec3f(${RAYLEIGH.scattering.join(", ")});
const MIE_SCATTERING = ${MIE.scattering};
const MIE_EXTINCTION = ${MIE.extinction};

fn rayleighPhase(c: f32) -> f32 {
  return 0.0596831 * (1.0 + c * c);
}
fn miePhase(c: f32) -> f32 {
  let g = ${MIE.g};
  let g2 = g * g;
  return 0.1193662 * (1.0 - g2) * (1.0 + c * c) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}
fn lobe(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}

fn columnAt(altitude: f32, second: bool) -> vec3f {
  let x = clamp(altitude / ${COLUMN.top}.0, 0.0, 1.0) * ${COLUMN.levels - 1}.0;
  let i = min(u32(x), ${COLUMN.levels - 2}u);
  let f = x - f32(i);
  if (second) {
    return mix(outdoors.scattered[i].rgb, outdoors.scattered[i + 1u].rgb, f);
  }
  return mix(outdoors.sunlight[i].rgb, outdoors.sunlight[i + 1u].rgb, f);
}

fn clearSky(height: f32, away: f32, cosine: f32) -> vec3f {
  let size = vec2f(textureDimensions(skyTable)) * vec2f(1.0, 0.5);
  let at = sqrt(clamp(vec2f(away / PI, height / (0.5 * PI)), vec2f(0.0), vec2f(1.0))) * (size - 1.0) + 0.5;
  let whole = vec2f(size.x, size.y * 2.0);
  let air = textureSampleLevel(skyTable, clampSampler, at / whole, 0.0).rgb;
  let glow = textureSampleLevel(skyTable, clampSampler, (at + vec2f(0.0, size.y)) / whole, 0.0).rgb;
  return air + glow * (miePhase(cosine) * ${1 / GLOW_SCALE});
}

// Air between the eye and something d metres off at a mean altitude: what
// it lets through, and what it adds.
struct Air {
  through: vec3f,
  added: vec3f,
}
fn airBetween(d: f32, altitude: f32, cosine: f32) -> Air {
  let haze = outdoors.skylight.w * exp(-altitude / ${MIE.height}.0);
  let rayleigh = RAYLEIGH * exp(-altitude / ${RAYLEIGH.height}.0);
  let extinction = rayleigh + MIE_EXTINCTION * haze;
  let through = exp(-extinction * d);
  let source = (rayleigh * rayleighPhase(cosine) + MIE_SCATTERING * haze * miePhase(cosine)) * columnAt(altitude, false)
    + (rayleigh + MIE_SCATTERING * haze) * columnAt(altitude, true);
  return Air(through, source / extinction * (1.0 - through));
}

fn clouds(p: vec2f, octaves: i32) -> f32 {
  var q = p;
  var sum = 0.0;
  var a = 0.5;
  for (var i = 0; i < octaves; i += 1) {
    sum += a * valueNoise(q);
    q = vec2f(1.6 * q.x + 1.2 * q.y, 1.6 * q.y - 1.2 * q.x) + 17.3;
    a *= 0.5;
  }
  return sum;
}
// How thick the lower deck is over a point, in metres on the ground.
fn heaped(p: vec2f, octaves: i32) -> f32 {
  let q = p / 2600.0;
  let drift = clouds(q * 0.31 + 40.0, 3);
  let cover = mix(0.72, 0.42, outdoors.life.y);
  return smoothstep(cover, cover + 0.3, clouds(q + drift, octaves) * 0.75 + drift * 0.42);
}
fn feathered(p: vec2f, octaves: i32) -> f32 {
  let q = p / 9000.0;
  let bent = q + 0.8 * vec2f(clouds(q * 0.7, 3), clouds(q * 0.7 + 9.0, 3));
  let strands = clouds(vec2f(bent.x * 0.9 + bent.y * 0.5, bent.y * 4.6 - bent.x * 2.0), octaves);
  return smoothstep(0.44, 0.86, strands) * smoothstep(0.3, 0.62, clouds(q * 0.6 + 3.0, 3));
}

// One deck of cloud over the sky: how much light it holds and hides.
fn deck(sky: vec3f, dir: vec3f, cosine: f32, high: bool) -> vec3f {
  let above = select(2600.0, 7200.0, high);
  let radius = 6360000.0;
  let b = radius * dir.y;
  let d = -b + sqrt(b * b + 2.0 * radius * above + above * above);
  let p = dir.xz * d;
  var depth: f32;
  var shade = 0.0;
  if (high) {
    depth = feathered(p, 5) * 0.32;
  } else {
    let here = heaped(p, 5);
    if (here <= 0.0) {
      return sky;
    }
    depth = here * 5.0;
    // Toward the sun through the deck itself: a low sun looks a long way.
    let lean = normalize(outdoors.sun.xz) * min(420.0 / max(abs(outdoors.sun.y), 0.08), 2400.0);
    shade = (heaped(p + lean * 0.25, 4) + heaped(p + lean * 0.6, 3) + heaped(p + lean, 2)) * 1.5;
  }
  let hidden = 1.0 - exp(-depth / max(dir.y + 0.06, 0.1));
  if (hidden <= 0.001) {
    return sky;
  }
  let altitude = above + ${LAKE}.0;
  let light = columnAt(altitude, false);
  // Droplets throw most light forward; what has scattered often comes back
  // from every side.
  let forward = mix(lobe(cosine, 0.78), lobe(cosine, -0.15), 0.35);
  let lit = light * (forward * exp(-shade - depth * 0.35) * 1.6 + 0.105 * exp(-shade * 0.28)) + columnAt(altitude, true) * 1.1;
  let air = airBetween(d, altitude * 0.4, cosine);
  let seen = max(air.through.g, 0.0);
  return sky * (1.0 - hidden * seen * select(0.62, 0.35, high)) + air.through * lit * hidden;
}

@fragment fn fs_outdoors(in: FullscreenOut) -> @location(0) vec4f {
  let bearing = in.uv.x * TAU;
  let height = in.uv.y * in.uv.y * 0.5 * PI;
  let dir = vec3f(cos(bearing) * cos(height), sin(height), sin(bearing) * cos(height));
  let sun = outdoors.sun.xyz;
  let cosine = clamp(dot(dir, sun), -1.0, 1.0);
  let flatSun = normalize(sun.xz);
  let away = acos(clamp(dot(vec2f(cos(bearing), sin(bearing)), flatSun), -1.0, 1.0));
  var light = clearSky(height, away, cosine);
  light = deck(light, dir, cosine, true);
  light = deck(light, dir, cosine, false);
  // The faint glow of the air itself, once everything else has gone.
  light += vec3f(0.00016, 0.0002, 0.00026);

  let up = height / outdoors.land.x;
  var covered = 0.0;
  if (up < 1.0) {
    let ground = textureSampleLevel(groundTex, clampSampler, vec2f(in.uv.x, 1.0 - up), 0.0);
    covered = ground.a;
    if (covered > 0.0) {
      let texel = 0.5 / f32(textureDimensions(reliefTex).y);
      let row = clamp((1.0 - up) * 0.25, texel, 0.25 - texel);
      let east = textureSampleLevel(reliefTex, clampSampler, vec2f(in.uv.x, row), 0.0).r * 2.0 - 1.0;
      let south = textureSampleLevel(reliefTex, clampSampler, vec2f(in.uv.x, row + 0.25), 0.0).r * 2.0 - 1.0;
      let far = textureSampleLevel(reliefTex, clampSampler, vec2f(in.uv.x, row + 0.5), 0.0).r;
      let clearance = textureSampleLevel(reliefTex, clampSampler, vec2f(in.uv.x, row + 0.75), 0.0).r * outdoors.land.w;
      let n = normalize(vec3f(east, sqrt(max(1.0 - east * east - south * south, 0.02)), south));
      let d = outdoors.land.y * exp(far * outdoors.land.z) * 1000.0;
      let altitude = ${LAKE}.0 + d * tan(height);
      let visible = smoothstep(-0.007, 0.007, outdoors.sun.w - clearance);
      let direct = columnAt(altitude, false) * max(dot(n, sun), 0.0) * visible;
      let open = outdoors.skylight.rgb * (0.5 + 0.5 * n.y);
      var land = ground.rgb * (direct + open) * INV_PI;
      // Lamps along the shore, a house here and there.
      let house = in.uv.x * 1100.0;
      let lot = cellHash(vec2f(floor(house), 51.0));
      let place = vec2f((fract(house) - 0.5) / 1100.0 * TAU, height - 0.0045 - lot * 0.011);
      land += vec3f(1.0, 0.55, 0.2) * outdoors.life.x * step(0.8, lot) * smoothstep(0.0011, 0.0004, length(place));
      let air = airBetween(d / cos(height), mix(${LAKE}.0, altitude, 0.5), cosine);
      land = land * air.through + air.added;
      light = mix(light, land, covered);
    }
  }
  return vec4f(min(light, vec3f(60000.0)), covered);
}
`;

// What a ray that leaves the room sees. footprint: the angle it covers, in
// radians (a pixel for the camera, wider for the rest). level: the panorama's
// mip. frame.sky: x nits of the sun's disc (0: hidden by the ridge or set),
// y the stars', z the moon's, w metres from the eye down to the lake.
const OUTDOORS_SKY = /* wgsl */ `
${NOISE}
// Only a ray as narrow as a pixel meets the sun's disc: the light it sends
// into the room is counted where it lands, through the shadow map.
const PIXEL = 0.004;

fn outdoorsAt(ray: vec3f, level: f32) -> vec4f {
  let uv = vec2f(fract(atan2(ray.z, ray.x) / TAU + 1.0), sqrt(asin(clamp(ray.y, 0.0, 1.0)) / (0.5 * PI)));
  return textureSampleLevel(panorama, linearSampler, uv, level);
}

// The moon is where a few days' crescent stands after sunset, lit from where
// the sun really is; the rest of its face by the Earth.
const MOON = vec3f(-0.22633, 0.11413, -0.96734);
fn moonLight(ray: vec3f, footprint: f32) -> vec3f {
  let radius = 0.00454;
  let across = normalize(cross(vec3f(0.0, 1.0, 0.0), MOON));
  let over = cross(MOON, across);
  let q = vec2f(dot(ray, across), dot(ray, over)) / radius;
  let l = length(q);
  let edge = max(footprint / radius, 0.02);
  let cover = (1.0 - smoothstep(1.0 - 0.5 * edge, 1.0 + 0.5 * edge, l)) * step(0.0, dot(ray, MOON));
  if (cover <= 0.0) {
    return vec3f(0.0);
  }
  let n = -MOON * sqrt(max(1.0 - l * l, 0.0)) + across * q.x + over * q.y;
  let day = smoothstep(-0.02, 0.12, dot(n, frame.sunDir.xyz));
  let maria = 0.72 + 0.5 * valueNoise(q * 2.3 + 7.0) * valueNoise(q * 5.1);
  return vec3f(1.0, 0.83, 0.62) * frame.sky.z * maria * (day + 0.0009) * cover;
}
fn starLight(ray: vec3f, footprint: f32) -> vec3f {
  let cell = vec2f(atan2(ray.z, ray.x), asin(clamp(ray.y, -1.0, 1.0))) * 105.0;
  let lot = cellHash(floor(cell) + 3.0);
  let size = max(0.05, footprint * 52.0);
  let place = fract(cell) - 0.5 - 0.6 * (vec2f(cellHash(floor(cell) + 11.0), cellHash(floor(cell) + 23.0)) - 0.5);
  let bright = pow(smoothstep(0.93, 1.0, lot), 4.0);
  return mix(vec3f(0.75, 0.86, 1.0), vec3f(1.0, 0.86, 0.7), cellHash(floor(cell) + 31.0)) * bright
    * (1.0 - smoothstep(0.0, size, length(place))) * pow(0.05 / size, 2.0) * frame.sky.y * smoothstep(0.02, 0.2, ray.y);
}

// The lake's slope at a point, from three sizes of wave; z is the share of
// their steepness too small to see from here.
fn lakeSlope(p: vec2f, reach: f32) -> vec3f {
  let time = frame.time.x;
  var slope = vec2f(0.0);
  var unseen = 0.0007;
  var size = 9.0;
  var turn = 0.4;
  for (var i = 0; i < 4; i += 1) {
    let steep = 0.021;
    let kept = 1.0 - smoothstep(0.15, 0.6, reach / size);
    unseen += steep * steep * (1.0 - kept * kept);
    if (kept > 0.0) {
      let along = vec2f(cos(turn), sin(turn));
      let q = p / size + along * time * (0.35 / sqrt(size));
      let e = 0.22;
      let h = valueNoise(q);
      slope += vec2f(valueNoise(q + vec2f(e, 0.0)) - h, valueNoise(q + vec2f(0.0, e)) - h) * (steep * 2.6 / e) * kept;
    }
    size *= 0.36;
    turn += 1.9;
  }
  return vec3f(slope, unseen);
}

fn lakeLight(ray: vec3f, footprint: f32, level: f32) -> vec3f {
  let down = max(-ray.y, 0.0004);
  let away = frame.sky.w / down;
  let p = ray.xz * away;
  let wave = lakeSlope(p, away * footprint / sqrt(down));
  let n = normalize(vec3f(-wave.x, 1.0, -wave.y));
  let spread = sqrt(wave.z);
  var mirrored = reflect(ray, n);
  // Waves too small to see lean what they reflect upward, and stretch it up
  // and down far more than across: a far shore stands in long streaks.
  mirrored.y = abs(mirrored.y) + spread * 0.7;
  mirrored = normalize(mirrored);
  let close = footprint < PIXEL;
  let blur = max(level, log2(1.0 + spread * 60.0) + select(1.0, 0.0, close));
  var seen = outdoorsAt(mirrored, blur).rgb;
  if (close) {
    seen = seen * 0.4 + 0.3 * outdoorsAt(normalize(mirrored + vec3f(0.0, spread * 0.8, 0.0)), blur).rgb
      + 0.3 * outdoorsAt(normalize(vec3f(mirrored.x, max(mirrored.y - spread * 0.65, 0.002), mirrored.z)), blur).rgb;
  }
  let facing = clamp(dot(n, -ray), 0.0, 1.0);
  let fresnel = 0.0204 + 0.9796 * pow(1.0 - max(facing, spread * 0.6), 5.0);
  // Down through the water, a little of the day comes back green.
  let overhead = textureSampleLevel(panorama, linearSampler, vec2f(0.5, 0.8), 9.0).rgb;
  let body = (overhead * PI + frame.sunRadiance.rgb * max(frame.sunDir.y, 0.0)) * vec3f(0.0011, 0.0046, 0.0052);
  var light = mix(body, seen, fresnel);
  // The sun's path (Cox and Munk 1954): how many facets here are tilted to
  // send it this way.
  let h = normalize(frame.sunDir.xyz - ray);
  let needed = -h.xz / h.y - wave.xy;
  let variance = wave.z + footprint * footprint * 0.25 + 0.00002;
  let facets = exp(-dot(needed, needed) / (2.0 * variance)) / (TAU * variance);
  let glint = 0.0204 + 0.9796 * pow(1.0 - clamp(dot(h, frame.sunDir.xyz), 0.0, 1.0), 5.0);
  light += frame.sunRadiance.rgb * min(glint * facets / (4.0 * max(down, 0.03) * pow(h.y, 4.0)), 60.0);
  return light;
}

fn skyRadiance(direction: vec3f, footprint: f32, level: f32) -> vec3f {
  let ray = normalize(direction);
  if (ray.y < 0.0) {
    return lakeLight(ray, footprint, level);
  }
  // A wide ray takes the mean of what it covers, not one bright texel.
  let wide = log2(max(footprint * ${(PANORAMA.width / (2 * Math.PI) / 4).toFixed(1)}, 1.0));
  let seen = outdoorsAt(ray, select(max(level, wide), level, footprint < PIXEL));
  var light = seen.rgb;
  if (footprint < PIXEL) {
    let open = 1.0 - seen.a;
    let off = length(ray - frame.sunDir.xyz);
    let radius = frame.sunDir.w;
    let limb = sqrt(max(1.0 - pow(off / radius, 2.0), 0.0));
    let disc = 1.0 - smoothstep(radius - 0.5 * footprint, radius + 0.5 * footprint, off);
    light += frame.sunRadiance.rgb * frame.sky.x * disc * (0.4 + 0.6 * limb) * open;
    light += (moonLight(ray, footprint) + starLight(ray, footprint)) * open;
  }
  return light;
}
`;

module.exports = {
  code,
  GLOW_SCALE,
  LAKE,
  OUTDOORS_SKY,
  PANORAMA,
  UNIFORM_FLOATS: 16 + COLUMN.levels * 8,
  entryPoints: [
    { stage: "vertex", name: "vs_fullscreen" },
    { stage: "fragment", name: "fs_outdoors" },
  ],
  bindings: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
};
