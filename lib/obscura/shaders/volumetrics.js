// Light in the air: a thin uniform haze inside a box (the rooms), lit by the
// sun through its shadow map, so the windows throw shafts. At half
// resolution each pixel marches its view ray from the eye to the surface
// (or haze.params.x metres into the sky) in haze.params.y steps, jittered
// per pixel and frame for the anti-aliasing to resolve. Each step scatters
// toward the eye sun illuminance x Henyey-Greenstein phase x visibility x
// (1 - its own transmittance), attenuated by the haze in front of it. The
// haze only scatters (it absorbs nothing).
//
// Writes the in-scattered radiance (nits x exposure) and the transmittance;
// the anti-aliasing pass composites lit x transmittance + in-scattered.
const { CONSTANTS, FRAME_STRUCT, NOISE, RECONSTRUCT, frameBinding } = require("./common");

const HAZE_STRUCT = /* wgsl */ `
struct Haze {
  boxMin: vec4f,
  boxMax: vec4f,
  params: vec4f,
}
`;

// Bytes in the Haze uniform: min (w: scattering per metre), max (w:
// anisotropy g), params (march length in metres, steps).
const HAZE_BYTES = 48;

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
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var depthTex: texture_depth_2d;
@group(1) @binding(1) var shadowMap: texture_depth_2d;
@group(1) @binding(2) var shadowSampler: sampler_comparison;
@group(1) @binding(3) var fogOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var<uniform> haze: Haze;
${PHASE}
${SUN_VISIBILITY}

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
  // Where the ray is inside the hazy box.
  let inverse = 1.0 / select(dir, vec3f(1e-6), abs(dir) < vec3f(1e-6));
  let a = (haze.boxMin.xyz - eye) * inverse;
  let b = (haze.boxMax.xyz - eye) * inverse;
  let enter = max(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), 0.0);
  let exit = min(min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)), reach);
  let sigma = haze.boxMin.w;
  if (exit <= enter || sigma <= 0.0) {
    textureStore(fogOut, vec2i(id.xy), vec4f(0.0, 0.0, 0.0, 1.0));
    return;
  }
  let steps = max(u32(haze.params.y), 1u);
  let dt = (exit - enter) / f32(steps);
  let stepTransmittance = exp(-sigma * dt);
  let jitter = interleavedGradient(vec2f(id.xy) + f32(frame.counts.y % 64u) * vec2f(5.588238, 2.3));
  let sun = frame.sunRadiance.rgb * henyeyGreenstein(dot(frame.sunDir.xyz, dir), haze.boxMax.w);
  var scattered = vec3f(0.0);
  var transmittance = 1.0;
  if (frame.sunRadiance.x + frame.sunRadiance.y + frame.sunRadiance.z > 0.0) {
    for (var i = 0u; i < steps; i += 1u) {
      let p = eye + dir * (enter + (f32(i) + jitter) * dt);
      scattered += transmittance * sunVisibility(p) * (1.0 - stepTransmittance) * sun;
      transmittance *= stepTransmittance;
    }
  } else {
    transmittance = exp(-sigma * (exit - enter));
  }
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
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4]],
};
