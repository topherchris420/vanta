// The scene as a full-screen pass traces it: the bind group (passes/
// tracedScene.js) shared by the reflections, the per-pixel global
// illumination and the long exposure, and the WGSL that shades what their
// rays land on. Include TRACED_SCENE after the Frame binding, with `group`
// the bind group's index.
const { BRDF, SPLIT_SUM } = require("./brdf");
const { HIT_SHADING, TEXTURED_HITS } = require("./hitShading");
const { LIGHT_STRUCT, LOCAL_LIGHTS } = require("./lightTypes");
const { PROBE_STRUCTS, PROBE_SAMPLING } = require("./probeSampling");
const { SKY } = require("./sky");
const { TRACE } = require("./trace");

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

// Sampling the GGX distribution of visible normals (Heitz 2018), and the
// cosine lobe.
const SAMPLING = /* wgsl */ `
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

fn sampleCosine(n: vec3f, u: vec2f) -> vec3f {
  let r = sqrt(u.x);
  let phi = TAU * u.y;
  return normalize(tangentBasis(n) * vec3f(r * cos(phi), r * sin(phi), sqrt(max(0.0, 1.0 - u.x))));
}
`;

const structs = /* wgsl */ `
${LIGHT_STRUCT}
${PROBE_STRUCTS}
`;

const TRACED_SCENE = (group) => /* wgsl */ `
${structs}
@group(${group}) @binding(0) var<uniform> gi: GiGrid;
@group(${group}) @binding(1) var<storage, read> bvhNodes: array<BvhNode>;
@group(${group}) @binding(2) var<storage, read> trianglePositions: array<f32>;
@group(${group}) @binding(3) var<storage, read> triangleRecords: array<vec4u>;
@group(${group}) @binding(4) var<storage, read> capsules: array<vec4f>;
@group(${group}) @binding(5) var<storage, read> lights: array<Light>;
@group(${group}) @binding(6) var<storage, read> probeStates: array<vec4f>;
@group(${group}) @binding(7) var irradianceAtlas: texture_2d<f32>;
@group(${group}) @binding(8) var distanceAtlas: texture_2d<f32>;
@group(${group}) @binding(9) var linearSampler: sampler;
@group(${group}) @binding(10) var shadowMap: texture_depth_2d;
@group(${group}) @binding(11) var shadowSampler: sampler_comparison;
@group(${group}) @binding(12) var panorama: texture_2d<f32>;
@group(${group}) @binding(13) var<storage, read> triangleSurfaces: array<vec4u>;
@group(${group}) @binding(14) var surfaceLayers: texture_2d_array<f32>;
@group(${group}) @binding(15) var surfaceSampler: sampler;

fn capsuleCount() -> u32 {
  return gi.update.z;
}
${INDIRECT_AT_HIT}
${TRACE}
${BRDF}
${SPLIT_SUM}
${LOCAL_LIGHTS}
${SKY}
${PROBE_SAMPLING}
${TEXTURED_HITS}
${HIT_SHADING}
${SAMPLING}
`;

const TRACED_BINDINGS = (group) => Array.from({ length: 16 }, (_, binding) => [group, binding]);

module.exports = { INDIRECT_AT_HIT, SAMPLING, TRACED_BINDINGS, TRACED_SCENE };
