// The long exposure. While the camera is still, each frame adds one path a
// pixel to a running mean, as a film emulsion gathers light: what the frame
// passes approximate (one bounce traced, filtered, the rest from probes) is
// here simply integrated.
//
// A path starts at the G-buffer, whose jitter anti-aliases it (and, with the
// lens open, whose shifted view is one point on the lens, so depth of field
// is integrated too). There: the sun through its shadow map, one lamp behind
// a shadow ray to a random point on it, and one direction from one of the
// surface's lobes (clearcoat, GGX by its visible normals, or cosine), chosen
// by how much each sends back. The ray lands, takes the sun and a lamp
// again, and goes on; after BOUNCES the probes answer for all that is left.
//
// A few dozen paths a pixel are right on average and grainy to look at, where
// the live picture is smooth and a little wrong. So each pixel keeps the
// spread of its samples beside their mean, and the picture is developed from
// both: how far the mean and the live picture differ over the surface around
// it corrects the live picture, and the pixel's own mean replaces that as far
// as it holds more than its noise can explain. When the noise is too small to
// see, what is shown is the mean and nothing else. (prior: how many samples
// the live picture counts as, so the first ones bring no visible step.)
//
// film.a: whole part n, the samples; fraction the squared mean of their
// luminance over the mean of its square, 1 when they all agree.
//
// plan: x stride: one pixel in stride x stride is exposed each frame;
//       y which one; z most samples a pixel gathers; w most it remembers
//       while something in view is moving.
// blend: x the prior's weight; y 1 to start again; z 1 with the lens open,
//        when the live picture is no guide: it is sharp throughout.
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { POISSON, SUN_SHADOW } = require("./lighting");
const { TRACED_BINDINGS, TRACED_SCENE } = require("./tracedScene");

const BOUNCES = 4;
// A smooth lobe is followed at least this often for each time the matte one is.
const GLOSS_SHARE = 0.7;
// One path may bring at most this many times the live picture's light: a
// path that happens on a sunlit patch is one in thousands and would show as
// a speck for minutes. The limit rises as samples gather, each counting for
// less, so the light it holds back at first is let in later.
const LIMIT = { first: 4, growth: 2 };
// Relative noise too small to see, and noise that shows.
const UNSEEN = 0.008;
const SEEN = 0.03;

const code = /* wgsl */ `
${FRAME_STRUCT}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${RECONSTRUCT}
struct Film {
  plan: vec4u,
  blend: vec4f,
}
@group(1) @binding(0) var albedoTex: texture_2d<f32>;
@group(1) @binding(1) var normalTex: texture_2d<f32>;
@group(1) @binding(2) var emissiveTex: texture_2d<f32>;
@group(1) @binding(3) var motionTex: texture_2d<f32>;
@group(1) @binding(4) var depthTex: texture_depth_2d;
@group(1) @binding(5) var litTex: texture_2d<f32>;
@group(1) @binding(6) var filmTex: texture_2d<f32>;
@group(1) @binding(7) var filmOut: texture_storage_2d<rgba32float, write>;
@group(1) @binding(8) var developedOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(9) var<uniform> film: Film;
${TRACED_SCENE(2)}
${POISSON}
${SUN_SHADOW}

const BOUNCES = ${BOUNCES}u;

// A fresh pair of random numbers for each decision along a path.
fn chance2(pixel: vec2u, dimension: u32) -> vec2f {
  return random2(vec3u(pixel, frame.counts.y * 32u + dimension));
}

// One lamp's light on the surface, chosen in proportion to what each would
// send back unshadowed, behind a ray to a random point on the lamp.
fn lampSample(s: Surface, origin: vec3f, pixel: vec2u) -> vec3f {
  var u = chance2(pixel, 0u).x;
  var total = 0.0;
  var share = 0.0;
  var kept = vec3f(0.0);
  var chosen = 0u;
  for (var i = 0u; i < frame.counts.x; i += 1u) {
    let light = localLight(s, lights[i]);
    let w = luminance(light);
    if (w <= 0.0) {
      continue;
    }
    total += w;
    let odds = w / total;
    if (u < odds) {
      u /= odds;
      kept = light;
      share = w;
      chosen = i;
    } else {
      u = (u - odds) / (1.0 - odds);
    }
  }
  if (share <= 0.0) {
    return vec3f(0.0);
  }
  let lamp = lights[chosen];
  let toLamp = lamp.position.xyz - origin;
  let d = length(toLamp);
  let disc = chance2(pixel, 1u);
  let angle = disc.y * TAU;
  let basis = tangentBasis(toLamp / d);
  let aim = toLamp + (basis[0] * cos(angle) + basis[1] * sin(angle)) * sqrt(disc.x) * lamp.color.w;
  if (shadowRay(origin, normalize(aim), max(d - lamp.color.w - 0.02, 0.0))) {
    return vec3f(0.0);
  }
  return kept * (total / share);
}

struct Bounce {
  dir: vec3f,
  weight: vec3f,
  cone: f32,
}

// A mirror-like lobe: a visible normal, reflected, weighted by F x G2 / G1.
fn sampleLobe(s: Surface, f0: vec3f, roughness: f32, r: vec2f) -> Bounce {
  let alpha = max(roughness * roughness, 0.002);
  let basis = tangentBasis(s.normal);
  let ve = transpose(basis) * s.view;
  let h = basis * sampleVndf(vec3f(ve.xy, max(ve.z, 1e-3)), alpha, r);
  let dir = reflect(-s.view, h);
  let nol = dot(s.normal, dir);
  if (nol <= 0.0) {
    return Bounce(s.normal, vec3f(0.0), 1.0);
  }
  let nov = max(ve.z, 1e-3);
  let a2 = alpha * alpha;
  let g1 = 2.0 * nov / (nov + sqrt(a2 + (1.0 - a2) * nov * nov));
  let g2 = 4.0 * nol * nov * visibilitySmith(nov, nol, alpha);
  return Bounce(dir, fresnelSchlick(f0, max(dot(s.view, h), 0.0)) * (g2 / g1), frame.extra.y * 2.0 + alpha);
}

// The light one path brings back to the surface, beyond its own direct light.
fn gatherPath(s: Surface, start: vec3f, pixel: vec2u) -> vec3f {
  let nov = max(dot(s.normal, s.view), 1e-4);
  let coat = envBrdf(vec3f(0.04), s.clearcoatRoughness, nov).x * s.clearcoat;
  var odds = vec3f(
    coat,
    luminance(envBrdf(s.f0, s.roughness, nov)) * (1.0 - coat),
    luminance(s.diffuse) * (1.0 - coat) * frame.gi.w,
  );
  // Polished wood sends back a tenth as much from its gloss as from its
  // grain, yet a lamp mirrored in it is what stays noisy longest. So a smooth
  // lobe is followed at least this often; its weight below evens that out.
  let polish = 1.0 - smoothstep(vec2f(0.35), vec2f(0.75), vec2f(s.clearcoatRoughness, s.roughness));
  odds = vec3f(max(odds.xy, step(vec2f(1e-5), odds.xy) * polish * odds.z * ${GLOSS_SHARE}), odds.z);
  let total = odds.x + odds.y + odds.z;
  if (total <= 1e-5) {
    return vec3f(0.0);
  }
  let lobe = chance2(pixel, 2u).x * total;
  let r = chance2(pixel, 3u);
  var bounce: Bounce;
  if (lobe < odds.x) {
    bounce = sampleLobe(s, vec3f(0.04), s.clearcoatRoughness, r);
    bounce.weight *= s.clearcoat * total / odds.x;
  } else if (lobe < odds.x + odds.y) {
    bounce = sampleLobe(s, s.f0, s.roughness, r);
    bounce.weight *= (1.0 - coat) * total / odds.y;
  } else {
    bounce = Bounce(sampleCosine(s.normal, r), s.diffuse * ((1.0 - coat) * frame.gi.w * total / max(odds.z, 1e-6)), 0.05);
  }
  var light = vec3f(0.0);
  var through = bounce.weight;
  var dir = bounce.dir;
  var cone = bounce.cone;
  var origin = start;
  for (var i = 0u; i < BOUNCES; i += 1u) {
    if (max(through.x, max(through.y, through.z)) <= 1e-4) {
      break;
    }
    let hit = traceRay(origin, dir, 200.0);
    let body = capsuleDistance(origin, dir, select(200.0, hit.t, hit.found));
    if (body != NO_HIT) {
      // The visitor's own body: dark cloth, lit as the room around it is.
      light += through * hitIndirect(origin + dir * body, -dir, -dir) * 0.12;
      break;
    }
    if (!hit.found) {
      light += through * skyRadiance(dir, max(cone * 0.5, frame.extra.y), min(cone * 6.0, 3.0));
      break;
    }
    if (!hit.front && !triangleDoubleSided(hit.triangle)) {
      break;
    }
    let p = origin + dir * hit.t;
    var n = triangleNormal(hit.triangle);
    if (dot(n, dir) > 0.0) {
      n = -n;
    }
    let surface = surfaceAt(hit, p, cone * hit.t);
    let direct = sunIrradianceAt(p, n) + lampIrradianceAt(p, n, chance2(pixel, 4u + i * 3u).x);
    light += through * (surface.emissive + surface.albedo * direct * INV_PI);
    through *= surface.albedo;
    if (i + 1u == BOUNCES || frame.gi.w <= 0.0) {
      light += through * hitIndirect(p, n, -dir);
      break;
    }
    // Russian roulette: dim paths end early, the rest stand for them.
    if (i > 0u) {
      let survive = clamp(max(through.x, max(through.y, through.z)) * 1.5, 0.05, 0.95);
      if (chance2(pixel, 5u + i * 3u).x > survive) {
        break;
      }
      through /= survive;
    }
    dir = sampleCosine(n, chance2(pixel, 6u + i * 3u));
    origin = p + n * 0.004;
    cone = 0.3;
  }
  return light;
}

// Another sample in a pixel's mean, n of them with it.
fn expose(before: vec4f, light: vec3f, n: f32) -> vec4f {
  let mean = mix(before.rgb, light, 1.0 / n);
  let was = luminance(before.rgb);
  let square = mix(was * was / max(fract(before.a), 1e-3), pow(luminance(light), 2.0), 1.0 / n);
  let level = luminance(mean);
  return vec4f(mean, n + select(0.998, clamp(level * level / square, 1e-3, 0.998), square > 0.0));
}

// How much the mean itself is still uncertain: its variance. A few samples
// that agree may only have been lucky.
fn uncertainty(sample: vec4f) -> f32 {
  let level = luminance(sample.rgb);
  return level * level * max(1.0 / max(fract(sample.a), 1e-3) - 1.0, 0.04) / max(floor(sample.a), 1.0);
}

fn placeOf(pixel: vec2i, size: vec2f, depth: f32) -> vec3f {
  return worldFromDepth((vec2f(pixel) + 0.5) / size, depth);
}

const TAPS = 17u;

fn develop(pixel: vec2i, own: vec4f, live: vec3f) -> vec3f {
  let exposure = frame.time.w;
  let size = vec2f(textureDimensions(depthTex));
  let ownMean = own.rgb * exposure;
  let depth = textureLoad(depthTex, pixel, 0);
  if (depth <= 0.0 || textureLoad(emissiveTex, pixel, 0).a > 0.5) {
    let n = floor(own.a);
    return mix(live, ownMean, n / (n + film.blend.x));
  }
  let place = placeOf(pixel, size, depth);
  let normalSample = textureLoad(normalTex, pixel, 0);
  let n = octDecode(normalSample.xy);
  let slack = 0.004 * length(frame.cameraPos.xyz - place) + 0.002;
  let angle = (interleavedGradient(vec2f(pixel)) + f32(frame.counts.y % 64u) * 0.618034) * TAU;
  let turn = mat2x2f(cos(angle), sin(angle), -sin(angle), cos(angle));
  let reach = max(size.y * 0.01, 3.0);
  var means: array<vec4f, TAPS>;
  var lives: array<vec3f, TAPS>;
  var shares: array<f32, TAPS>;
  var meanSum = vec3f(0.0);
  var liveSum = vec3f(0.0);
  var samples = 0.0;
  var total = 0.0;
  for (var i = 0u; i < TAPS; i += 1u) {
    var mean = own;
    var here = live;
    var w = 1.0;
    if (i > 0u) {
      if (film.blend.y > 0.5) {
        break;
      }
      let tap = pixel + vec2i(round(turn * POISSON[i - 1u] * reach));
      if (any(tap < vec2i(0)) || any(tap >= vec2i(size))) {
        continue;
      }
      let tapDepth = textureLoad(depthTex, tap, 0);
      if (tapDepth <= 0.0 || textureLoad(emissiveTex, tap, 0).a > 0.5) {
        continue;
      }
      let tapNormal = textureLoad(normalTex, tap, 0);
      w = pow(max(dot(n, octDecode(tapNormal.xy)), 0.0), 32.0)
        * exp(-abs(dot(placeOf(tap, size, tapDepth) - place, n)) / slack)
        * exp(-8.0 * abs(tapNormal.z - normalSample.z) - 4.0 * abs(tapNormal.w - normalSample.w));
      mean = textureLoad(filmTex, tap, 0);
      here = textureLoad(litTex, tap, 0).rgb;
    }
    let count = floor(mean.a);
    if (count < 1.0) {
      continue;
    }
    means[i] = vec4f(mean.rgb * exposure, mean.a);
    lives[i] = here;
    shares[i] = w;
    meanSum += means[i].rgb * w * count;
    liveSum += here * w * count;
    samples += w * count;
    total += w;
  }
  if (total <= 0.0) {
    return live;
  }
  // What the exposure says of the light here, over the surface around.
  let open = film.blend.z > 0.5;
  let correction = clamp(meanSum / max(liveSum, vec3f(1e-5)), vec3f(0.0), vec3f(16.0));
  let around = meanSum / samples;
  let smoothed = select(live * correction, around, open);
  // How far single pixels stray from that, and how far noise alone would.
  var strays = 0.0;
  var noise = 0.0;
  for (var i = 0u; i < TAPS; i += 1u) {
    if (shares[i] <= 0.0) {
      continue;
    }
    let expected = select(lives[i] * correction, around, open);
    strays += shares[i] * pow(luminance(means[i].rgb - expected), 2.0);
    noise += shares[i] * uncertainty(means[i]);
  }
  strays /= total;
  noise /= total;
  let detail = max((strays - 1.5 * noise) / max(strays, 1e-9), 0.0);
  let clear = 1.0 - smoothstep(${UNSEEN}, ${SEEN}, sqrt(noise) / max(luminance(around), 1e-4));
  let trusted = select(0.0, max(detail, clear), own.a >= 1.0);
  let each = samples / total;
  return mix(live, mix(smoothed, ownMean, trusted), each / (each + film.blend.x));
}

@compute @workgroup_size(8, 8) fn cs_film(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(depthTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let pixel = vec2i(id.xy);
  let exposure = frame.time.w;
  let live = textureLoad(litTex, pixel, 0);
  let motion = textureLoad(motionTex, pixel, 0);
  var gathered = textureLoad(filmTex, pixel, 0);
  // Start again: everywhere, or under something that moves.
  if (film.blend.y > 0.5 || length(motion.xy * vec2f(size)) > 0.2) {
    gathered = vec4f(0.0);
  }
  let stride = film.plan.x;
  let mine = (id.x % stride) + (id.y % stride) * stride == film.plan.y;
  if (mine && floor(gathered.a) < f32(film.plan.z)) {
    let depth = textureLoad(depthTex, pixel, 0);
    let emissive = textureLoad(emissiveTex, pixel, 0);
    var light = live.rgb / exposure;
    if (depth > 0.0 && emissive.a < 0.5) {
      let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
      let albedoSample = textureLoad(albedoTex, pixel, 0);
      let normalSample = textureLoad(normalTex, pixel, 0);
      let metal = normalSample.w;
      var s: Surface;
      s.position = worldFromDepth(uv, depth);
      s.normal = octDecode(normalSample.xy);
      let eye = frame.cameraPos.xyz - s.position;
      let distance = length(eye);
      s.view = eye / distance;
      s.diffuse = albedoSample.rgb * (1.0 - metal);
      s.f0 = mix(vec3f(0.04), albedoSample.rgb, metal);
      s.roughness = normalSample.z;
      s.clearcoat = motion.z;
      s.clearcoatRoughness = motion.w;
      s.sheen = albedoSample.a;
      s.sheenColor = albedoSample.rgb;
      light = emissive.rgb;
      let sun = frame.sunDir.xyz;
      if (dot(s.normal, sun) > 0.0) {
        light += shade(s, sun, frame.sunDir.w) * frame.sunRadiance.rgb * sunShadow(s.position, s.normal, vec2f(id.xy));
      }
      let origin = s.position + s.normal * max(0.004, distance * 0.001);
      light += lampSample(s, origin, id.xy);
      let bounced = gatherPath(s, origin, id.xy);
      let limit = (${LIMIT.first}.0 + ${LIMIT.growth}.0 * sqrt(floor(gathered.a))) * max(luminance(live.rgb), 0.004) / exposure;
      light += bounced * min(1.0, limit / max(luminance(bounced), 1e-6));
    }
    if (all(light == light)) {
      gathered = expose(gathered, min(light, vec3f(1e6)), min(floor(gathered.a) + 1.0, f32(film.plan.w)));
    }
  }
  textureStore(filmOut, pixel, gathered);
  textureStore(developedOut, pixel, vec4f(min(develop(pixel, gathered, live.rgb), vec3f(60000.0)), live.a));
}
`;

module.exports = {
  code,
  BOUNCES,
  entryPoints: [{ stage: "compute", name: "cs_film" }],
  bindings: [[0, 0], ...Array.from({ length: 10 }, (_, i) => [1, i]), ...TRACED_BINDINGS(2)],
};
