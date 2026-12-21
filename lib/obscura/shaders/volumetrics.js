// Light in the air: a thin uniform haze inside a box (the rooms), lit by the
// sun through its shadow map, so the windows throw shafts. At half
// resolution each pixel marches its view ray from the eye to the surface
// (or haze.params.x metres into the sky) in haze.params.y steps, jittered
// per pixel and frame for the anti-aliasing to resolve. Each step scatters
// toward the eye sun illuminance x Henyey-Greenstein phase x visibility x
// (1 - its own transmittance), attenuated by the haze in front of it. The
// haze only scatters (it absorbs nothing).
//
// Two more media share the march, for scenes that ask for them (both off
// when their counts and coefficients are zero):
//
// - Smoke: up to four plumes from funnel tops, each a Gaussian tube that
//   drifts along haze.smokeDrift, widening linearly and thinning as it
//   spreads (the smoke's mass is conserved across each section) and as it
//   settles out over haze.smokeParams.z metres. Smoke absorbs as well as
//   scatters (single-scattering albedo haze.smokeParams.y). It is lit by
//   the scene's lamps, a few drawn at random per step and weighted up so
//   the sum is unbiased (the anti-aliasing averages the noise), and by the
//   night sky's illuminance (haze.smokeBoxMax.w, lux) from above.
// - Lamp light in clear air: aerosol scattering haze.air.x per metre,
//   isotropic, integrated along the view ray in closed form for each lamp
//   (sigma I / 4 pi x the angle the ray subtends at the lamp, over the
//   perpendicular distance).
//
// Writes the in-scattered radiance (nits x exposure) and the transmittance;
// the anti-aliasing pass composites lit x transmittance + in-scattered.
const { CONSTANTS, FRAME_STRUCT, NOISE, RECONSTRUCT, frameBinding } = require("./common");
const { LIGHT_STRUCT } = require("./lightTypes");

const HAZE_STRUCT = /* wgsl */ `
struct Haze {
  boxMin: vec4f,
  boxMax: vec4f,
  params: vec4f,
  smoke: array<vec4f, 4>,
  smokeDrift: vec4f,
  smokeParams: vec4f,
  smokeBoxMin: vec4f,
  smokeBoxMax: vec4f,
  air: vec4f,
}
`;

// Bytes in the Haze uniform: min (w: scattering per metre), max (w:
// anisotropy g), params (march length in metres, steps); four plume tops
// (xyz, radius in metres); drift (unit direction, widening per metre);
// smoke (extinction per metre at the top, single-scattering albedo, decay
// length in metres, plume count); the plumes' box (min w: anisotropy g;
// max w: sky illuminance in lux); air (lamp scattering per metre, smoke
// steps, lamps drawn per step).
const HAZE_BYTES = 192;

// Henyey-Greenstein: the share of light scattered at an angle whose cosine
// is c, per steradian; g > 0 scatters forward.
const PHASE = /* wgsl */ `
fn henyeyGreenstein(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}
`;

// Whether the sun reaches a point in the air: one hardware-filtered tap of
// the shadow map; outside the map, it does.
const SUN_VISIBILITY = /* wgsl */ `
fn sunVisibility(p: vec3f) -> f32 {
  let clip = frame.sunViewProj * vec4f(p, 1.0);
  let uv = clip.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || clip.z >= 1.0 || clip.z <= 0.0) {
    return 1.0;
  }
  return textureSampleCompareLevel(shadowMap, shadowSampler, uv, clip.z);
}
`;

const code = /* wgsl */ `
${FRAME_STRUCT}
${HAZE_STRUCT}
${CONSTANTS}
${NOISE}
${LIGHT_STRUCT}
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var depthTex: texture_depth_2d;
@group(1) @binding(1) var shadowMap: texture_depth_2d;
@group(1) @binding(2) var shadowSampler: sampler_comparison;
@group(1) @binding(3) var fogOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var<uniform> haze: Haze;
@group(1) @binding(5) var<storage, read> lights: array<Light>;
${PHASE}
${SUN_VISIBILITY}

fn smokeDensity(p: vec3f) -> f32 {
  var sigma = 0.0;
  let count = u32(haze.smokeParams.w);
  let drift = haze.smokeDrift.xyz;
  for (var j = 0u; j < count; j++) {
    let top = haze.smoke[j];
    let rel = p - top.xyz;
    let s = dot(rel, drift);
    if (s < -top.w) {
      continue;
    }
    let along = max(s, 0.0);
    let radius = top.w + haze.smokeDrift.w * along;
    let lateral = rel - drift * along;
    let r2 = dot(lateral, lateral) / (radius * radius);
    if (r2 > 9.0) {
      continue;
    }
    let spread = top.w / radius;
    let onset = smoothstep(-top.w, 0.0, s);
    sigma += haze.smokeParams.x * spread * spread * exp(-r2) * exp(-along / haze.smokeParams.z) * onset;
  }
  return sigma;
}

// Illuminance (lux, per channel) at p from draws lamps picked at random,
// weighted to estimate all of them.
fn lampIlluminance(p: vec3f, seed: f32, draws: u32) -> vec3f {
  let count = frame.counts.x;
  if (count == 0u) {
    return vec3f(0.0);
  }
  var sum = vec3f(0.0);
  for (var k = 0u; k < draws; k++) {
    let pick = min(u32(fract(seed + f32(k) * 0.618034) * f32(count)), count - 1u);
    let light = lights[pick];
    let toLight = light.position.xyz - p;
    let d2 = max(dot(toLight, toLight), 0.01);
    let range = light.position.w;
    var window = 1.0;
    if (range > 0.0) {
      let r = clamp(1.0 - pow(sqrt(d2) / range, 4.0), 0.0, 1.0);
      window = r * r;
    }
    sum += light.color.rgb * window / d2;
  }
  return sum * f32(count) / f32(draws);
}

// Lamp light scattered toward the eye by clear air along [0, reach] of the
// ray, isotropically, all lamps, in closed form.
fn airGlow(eye: vec3f, dir: vec3f, reach: f32) -> vec3f {
  let sigma = haze.air.x;
  if (sigma <= 0.0) {
    return vec3f(0.0);
  }
  var sum = vec3f(0.0);
  for (var i = 0u; i < frame.counts.x; i++) {
    let light = lights[i];
    let rel = light.position.xyz - eye;
    let tc = dot(rel, dir);
    let h = max(length(rel - dir * tc), max(light.color.w, 0.02));
    let subtended = atan((reach - tc) / h) - atan(-tc / h);
    sum += light.color.rgb * subtended / h;
  }
  return sum * sigma / (4.0 * PI);
}

@compute @workgroup_size(8, 8) fn cs_volumetrics(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(fogOut);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let full = vec2f(textureDimensions(depthTex));
  let uv = (vec2f(id.xy) * 2.0 + 1.0) / full;
  let depth = textureLoad(depthTex, min(vec2i(id.xy) * 2, vec2i(full) - 1), 0);
  let eye = frame.cameraPos.xyz;
  let far = haze.params.x;
  var dir = normalize(worldFromDepth(uv, max(depth, 1e-7)) - eye);
  var reach = far;
  if (depth > 0.0) {
    reach = min(length(worldFromDepth(uv, depth) - eye), far);
  }
  var scattered = vec3f(0.0);
  var transmittance = 1.0;
  // Sunlight in the box of haze.
  let inverse = 1.0 / select(dir, vec3f(1e-6), abs(dir) < vec3f(1e-6));
  let a = (haze.boxMin.xyz - eye) * inverse;
  let b = (haze.boxMax.xyz - eye) * inverse;
  let enter = max(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), 0.0);
  let exit = min(min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)), reach);
  let sigma = haze.boxMin.w;
  let jitter = interleavedGradient(vec2f(id.xy) + f32(frame.counts.y % 64u) * vec2f(5.588238, 2.3));
  if (exit > enter && sigma > 0.0) {
    let steps = max(u32(haze.params.y), 1u);
    let dt = (exit - enter) / f32(steps);
    let stepTransmittance = exp(-sigma * dt);
    let sun = frame.sunRadiance.rgb * henyeyGreenstein(dot(frame.sunDir.xyz, dir), haze.boxMax.w);
    if (frame.sunRadiance.x + frame.sunRadiance.y + frame.sunRadiance.z > 0.0) {
      for (var i = 0u; i < steps; i += 1u) {
        let p = eye + dir * (enter + (f32(i) + jitter) * dt);
        scattered += transmittance * sunVisibility(p) * (1.0 - stepTransmittance) * sun;
        transmittance *= stepTransmittance;
      }
    } else {
      transmittance = exp(-sigma * (exit - enter));
    }
  }
  // Smoke, in the plumes' box.
  if (haze.smokeParams.w > 0.5) {
    let sa = (haze.smokeBoxMin.xyz - eye) * inverse;
    let sb = (haze.smokeBoxMax.xyz - eye) * inverse;
    let sEnter = max(max(max(min(sa.x, sb.x), min(sa.y, sb.y)), min(sa.z, sb.z)), 0.0);
    let sExit = min(min(min(max(sa.x, sb.x), max(sa.y, sb.y)), max(sa.z, sb.z)), reach);
    if (sExit > sEnter) {
      let steps = max(u32(haze.air.y), 1u);
      let draws = max(u32(haze.air.z), 1u);
      let dt = (sExit - sEnter) / f32(steps);
      let albedo = haze.smokeParams.y;
      let g = haze.smokeBoxMin.w;
      // Sky light from above, scattered toward the eye (the sky taken as
      // a uniform upper hemisphere: radiance E / pi).
      let skyLight = vec3f(haze.smokeBoxMax.w / PI) * 0.5;
      for (var i = 0u; i < steps; i += 1u) {
        let p = eye + dir * (sEnter + (f32(i) + jitter) * dt);
        let extinction = smokeDensity(p);
        if (extinction <= 1e-5) {
          continue;
        }
        let stepT = exp(-extinction * dt);
        let seed = fract(jitter * 7.13 + f32(i) * 0.37 + f32(frame.counts.y % 97u) * 0.173);
        let lamps = lampIlluminance(p, seed, draws);
        // Lamps are below the plumes: their light reaches the eye at the
        // angle between the ray and up, roughly.
        let phase = henyeyGreenstein(dot(vec3f(0.0, -1.0, 0.0), dir), g);
        let source = albedo * (lamps * phase + skyLight);
        scattered += transmittance * (1.0 - stepT) * source;
        transmittance *= stepT;
      }
    }
  }
  scattered += transmittance * airGlow(eye, dir, reach);
  textureStore(fogOut, vec2i(id.xy), vec4f(min(scattered * frame.time.w, vec3f(60000.0)), transmittance));
}
`;

module.exports = {
  code,
  HAZE_BYTES,
  HAZE_STRUCT,
  PHASE,
  SUN_VISIBILITY,
  entryPoints: [{ stage: "compute", name: "cs_volumetrics" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5]],
};
