// Traced reflections, at half resolution, for surfaces smoother than
// MAX_ROUGHNESS (rougher ones take their specular from the probes).
//
// cs_trace_reflections: each half-resolution pixel takes one of the four
// full-resolution pixels under it (a different one each frame), samples a
// microfacet normal from the GGX distribution of visible normals (Heitz
// 2018), traces the reflected ray through the fixed triangles, and shades
// the hit as a probe ray would; a miss sees the sky. Writes radiance in
// nits and the surface's distance from the eye (-1: not traced).
//
// cs_accumulate_reflections: blends with last frame's answer, reprojected by
// the motion vectors and clamped to this frame's neighbourhood, more
// strongly the rougher (noisier) the surface. The lighting pass filters the
// result once more, as wide as the roughness, and applies the split-sum DFG.
const { BRDF } = require("./brdf");
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { HIT_SHADING } = require("./hitShading");
const { LIGHT_STRUCT, LOCAL_LIGHTS, MAX_ROUGHNESS } = require("./lighting");
const { PROBE_STRUCTS, PROBE_SAMPLING } = require("./probeSampling");
const { SKY } = require("./sky");
const { TRACE } = require("./trace");

// Sampling the GGX distribution of visible normals.
const VNDF = /* wgsl */ `
fn tangentBasis(n: vec3f) -> mat3x3f {
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9);
  let t = normalize(cross(up, n));
  return mat3x3f(t, cross(n, t), n);
}

// ve: the view direction in the surface's tangent frame (z = normal).
fn sampleVndf(ve: vec3f, alpha: f32, u: vec2f) -> vec3f {
  let vh = normalize(vec3f(alpha * ve.x, alpha * ve.y, ve.z));
  let lensq = vh.x * vh.x + vh.y * vh.y;
  let t1 = select(vec3f(1.0, 0.0, 0.0), vec3f(-vh.y, vh.x, 0.0) * inverseSqrt(max(lensq, 1e-12)), lensq > 0.0);
  let t2 = cross(vh, t1);
  let r = sqrt(u.x);
  let phi = TAU * u.y;
  let p1 = r * cos(phi);
  let s = 0.5 * (1.0 + vh.z);
  let p2 = (1.0 - s) * sqrt(max(0.0, 1.0 - p1 * p1)) + s * r * sin(phi);
  let nh = p1 * t1 + p2 * t2 + sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2)) * vh;
  return normalize(vec3f(alpha * nh.x, alpha * nh.y, max(1e-6, nh.z)));
}
`;

// The bounced light at a hit, for rays traced from the screen: the probes
// once they are ready, else the flat ambient, scaled by frame.gi.w (0 for
// Direct only).
const INDIRECT_AT_HIT = /* wgsl */ `
fn hitIndirect(p: vec3f, n: vec3f, v: vec3f) -> vec3f {
  if (frame.gi.x > 0.5) {
    return sampleIrradiance(p, n, v) * frame.gi.w;
  }
  return vec3f(frame.gi.y) * frame.gi.w;
}
`;

const code = /* wgsl */ `
${FRAME_STRUCT}
${LIGHT_STRUCT}
${PROBE_STRUCTS}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var albedoTex: texture_2d<f32>;
@group(1) @binding(1) var normalTex: texture_2d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var motionTex: texture_2d<f32>;
@group(1) @binding(4) var rawOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(5) var rawTex: texture_2d<f32>;
@group(1) @binding(6) var historyTex: texture_2d<f32>;
@group(1) @binding(7) var reflectionOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(0) var<uniform> gi: GiGrid;
@group(2) @binding(1) var<storage, read> bvhNodes: array<BvhNode>;
@group(2) @binding(2) var<storage, read> trianglePositions: array<f32>;
@group(2) @binding(3) var<storage, read> triangleRecords: array<vec4u>;
@group(2) @binding(4) var<storage, read> capsules: array<vec4f>;
@group(2) @binding(5) var<storage, read> lights: array<Light>;
@group(2) @binding(6) var<storage, read> probeStates: array<vec4f>;
@group(2) @binding(7) var irradianceAtlas: texture_2d<f32>;
@group(2) @binding(8) var distanceAtlas: texture_2d<f32>;
@group(2) @binding(9) var linearSampler: sampler;
@group(2) @binding(10) var shadowMap: texture_depth_2d;
@group(2) @binding(11) var shadowSampler: sampler_comparison;
@group(2) @binding(12) var panorama: texture_2d<f32>;

const MAX_ROUGHNESS = ${MAX_ROUGHNESS};

fn capsuleCount() -> u32 {
  return gi.update.z;
}

${INDIRECT_AT_HIT}

${TRACE}
${BRDF}
${LOCAL_LIGHTS}
${SKY}
${PROBE_SAMPLING}
${HIT_SHADING}
${VNDF}

@compute @workgroup_size(8, 8) fn cs_trace_reflections(@builtin(global_invocation_id) id: vec3u) {
  let outSize = textureDimensions(rawOut);
  if (id.x >= outSize.x || id.y >= outSize.y) {
    return;
  }
  let size = textureDimensions(depthTex);
  let step = frame.counts.y % 4u;
  let pixel = min(vec2i(id.xy) * 2 + vec2i(i32(step & 1u), i32(step >> 1u)), vec2i(size) - 1);
  let depth = textureLoad(depthTex, pixel, 0);
  let normalSample = textureLoad(normalTex, pixel, 0);
  let roughness = normalSample.z;
  if (depth <= 0.0 || roughness >= MAX_ROUGHNESS) {
    textureStore(rawOut, vec2i(id.xy), vec4f(0.0, 0.0, 0.0, -1.0));
    return;
  }
  let uv = (vec2f(pixel) + 0.5) / vec2f(size);
  let world = worldFromDepth(uv, depth);
  let distance = length(world - frame.cameraPos.xyz);
  let n = octDecode(normalSample.xy);
  let v = normalize(frame.cameraPos.xyz - world);
  let basis = tangentBasis(n);
  let ve = transpose(basis) * v;
  let r = random2(vec3u(id.xy, frame.counts.y * 3u + 1u));
  let h = basis * sampleVndf(ve, roughness * roughness, r);
  var dir = reflect(-v, h);
  if (dot(dir, n) <= 0.0) {
    dir = reflect(-v, n);
  }
  let origin = world + n * max(0.01, distance * 0.002);
  let hit = traceRay(origin, dir, 200.0);
  var radiance: vec3f;
  if (hit.found) {
    let chance = random2(vec3u(id.yx, frame.counts.y * 3u + 2u)).x;
    radiance = shadeHit(hit, origin, dir, chance);
  } else {
    radiance = skyRadiance(dir, frame.extra.y * 2.0 + roughness * 0.5, roughness * 6.0);
  }
  textureStore(rawOut, vec2i(id.xy), vec4f(min(radiance, vec3f(60000.0)), distance));
}

@compute @workgroup_size(8, 8) fn cs_accumulate_reflections(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(rawTex));
  let here = vec2i(id.xy);
  if (here.x >= size.x || here.y >= size.y) {
    return;
  }
  let raw = textureLoad(rawTex, here, 0);
  if (raw.a < 0.0) {
    textureStore(reflectionOut, here, raw);
    return;
  }
  // This frame's neighbourhood, to keep stale history from ghosting.
  var lo = raw.rgb;
  var hi = raw.rgb;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = textureLoad(rawTex, clamp(here + vec2i(x, y), vec2i(0), size - 1), 0);
      if (tap.a >= 0.0) {
        lo = min(lo, tap.rgb);
        hi = max(hi, tap.rgb);
      }
    }
  }
  let full = vec2i(textureDimensions(motionTex));
  let pixel = min(here * 2, full - 1);
  let roughness = textureLoad(normalTex, pixel, 0).z;
  let uv = (vec2f(pixel) + 0.5) / vec2f(full);
  let previous = uv - textureLoad(motionTex, pixel, 0).xy;
  var blend = 1.0;
  var history = vec3f(0.0);
  if (all(previous >= vec2f(0.0)) && all(previous < vec2f(1.0))) {
    let old = textureLoad(historyTex, vec2i(previous * vec2f(size)), 0);
    if (old.a >= 0.0 && abs(old.a - raw.a) < 0.05 * raw.a + 0.02) {
      history = clamp(old.rgb, lo, hi);
      blend = mix(0.35, 0.1, clamp(roughness / MAX_ROUGHNESS, 0.0, 1.0));
    }
  }
  textureStore(reflectionOut, here, vec4f(mix(history, raw.rgb, blend), raw.a));
}
`;

module.exports = {
  code,
  INDIRECT_AT_HIT,
  VNDF,
  entryPoints: [
    { stage: "compute", name: "cs_trace_reflections" },
    { stage: "compute", name: "cs_accumulate_reflections" },
  ],
  bindings: [
    [0, 0],
    [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7],
    [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8], [2, 9], [2, 10], [2, 11], [2, 12],
  ],
};
