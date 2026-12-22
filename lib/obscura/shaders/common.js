// WGSL shared by Obscura's programs. Each program includes the pieces it
// needs exactly once; tests/obscuraShaders.test.js holds them to that.

// Per-frame values every pass reads. Matrices are column-major, as in
// three.js. Radiance is in nits; `time.w` is the exposure the lit buffer is
// pre-multiplied by, so a sunlit wall and a bulb both fit in half floats.
// `post.x` is this frame's exposure over the last one's, for the history
// the anti-aliasing keeps (0: there is none); `post.z` falls below 1 while
// the light changes, for the per-pixel bounced light's memory. `counts`:
// lamps, frame, 1 once the camera has been still a while, 1 when the bounced
// light is traced for each pixel (shaders/gather.js).
const FRAME_STRUCT = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  prevViewProj: mat4x4f,
  viewProjUnjittered: mat4x4f,
  sunViewProj: mat4x4f,
  cameraPos: vec4f,
  viewport: vec4f,
  jitter: vec4f,
  sunDir: vec4f,
  sunRadiance: vec4f,
  sky: vec4f,
  time: vec4f,
  counts: vec4u,
  shadowSize: vec4f,
  gi: vec4f,
  extra: vec4f,
  post: vec4f,
}
`;

// Bytes in the Frame uniform: five matrices and twelve vectors.
const FRAME_BYTES = 5 * 64 + 12 * 16;

const MESH_STRUCTS = /* wgsl */ `
struct Object {
  model: mat4x4f,
  prevModel: mat4x4f,
  normal: mat3x3f,
  material: u32,
  skin: u32,
  flags: u32,
  pad: u32,
}

struct Material {
  baseColor: vec4f,
  emissive: vec4f,
  params: vec4f,
  coat: vec4f,
  sheenColor: vec4f,
  mapRow0: vec4f,
  mapRow1: vec4f,
  detailRow0: vec4f,
  detailRow1: vec4f,
  flags: vec4u,
  surface: vec4f,
}
`;

// Bytes per Object and per Material in their storage arrays. A Material's
// surface holds its rounded edges' radius (m) and paint wear (bevel.js).
const OBJECT_BYTES = 192;
const MATERIAL_BYTES = 176;

const CONSTANTS = /* wgsl */ `
const PI = 3.14159265358979;
const TAU = 6.28318530717959;
const INV_PI = 0.318309886183791;
`;

// One triangle over the whole target; uv runs from its top left corner.
const FULLSCREEN = /* wgsl */ `
struct FullscreenOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn vs_fullscreen(@builtin(vertex_index) i: u32) -> FullscreenOut {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return FullscreenOut(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}
`;

const OCTAHEDRAL = /* wgsl */ `
fn signNotZero2(v: vec2f) -> vec2f {
  return select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0));
}
fn octEncode(n: vec3f) -> vec2f {
  let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  return select(p, (1.0 - abs(p.yx)) * signNotZero2(p), n.z < 0.0);
}
fn octDecode(e: vec2f) -> vec3f {
  var v = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) {
    let xy = (1.0 - abs(v.yx)) * signNotZero2(v.xy);
    v = vec3f(xy, v.z);
  }
  return normalize(v);
}
`;

const COLOR = /* wgsl */ `
fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}
fn linearToSrgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}
fn srgbToLinear(c: vec3f) -> vec3f {
  let lo = c / 12.92;
  let hi = pow((max(c, vec3f(0.0)) + 0.055) / 1.055, vec3f(2.4));
  return select(hi, lo, c <= vec3f(0.04045));
}
`;

// Hashes for per-pixel, per-frame randomness.
const NOISE = /* wgsl */ `
fn pcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
fn random2(seed: vec3u) -> vec2f {
  let a = pcg(seed.x + pcg(seed.y + pcg(seed.z)));
  let b = pcg(a);
  return vec2f(f32(a), f32(b)) / 4294967296.0;
}
fn interleavedGradient(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}
`;

// Positions from depth, for the full-screen passes.
const RECONSTRUCT = /* wgsl */ `
fn worldFromDepth(uv: vec2f, depth: f32) -> vec3f {
  let ndc = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
  let world = frame.invViewProj * ndc;
  return world.xyz / world.w;
}
`;

// The mesh vertex stage shared by the G-buffer and the shadow pass: object
// transform, GPU skinning, and the current and previous clip positions that
// make motion vectors. Bones are written as bind-inverse x bone x bind, so a
// skinned vertex is one weighted matrix away from the mesh's own frame;
// Object.pad holds where last frame's bones start.
const MESH_BINDINGS = /* wgsl */ `
@group(0) @binding(1) var<storage, read> objects: array<Object>;
@group(0) @binding(2) var<storage, read> bones: array<mat4x4f>;
@group(0) @binding(3) var<storage, read> materials: array<Material>;
`;

const MESH_VERTEX = /* wgsl */ `
struct VertexIn {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
  @location(6) bevel: vec4f,
  @location(7) bend: vec4f,
  @builtin(instance_index) instance: u32,
}
struct SkinIn {
  @location(4) joints: vec4u,
  @location(5) weights: vec4f,
}
struct Skinned {
  position: vec4f,
  previous: vec4f,
  normal: vec3f,
}
fn skinMatrix(base: u32, joints: vec4u, weights: vec4f) -> mat4x4f {
  return bones[base + joints.x] * weights.x + bones[base + joints.y] * weights.y
       + bones[base + joints.z] * weights.z + bones[base + joints.w] * weights.w;
}
fn skin(o: Object, position: vec3f, normal: vec3f, joints: vec4u, weights: vec4f) -> Skinned {
  let current = skinMatrix(o.skin, joints, weights);
  let previous = skinMatrix(o.pad, joints, weights);
  let p = vec4f(position, 1.0);
  var out: Skinned;
  out.position = current * p;
  out.previous = previous * p;
  out.normal = (current * vec4f(normal, 0.0)).xyz;
  return out;
}
`;

const frameBinding = (group, binding) => `@group(${group}) @binding(${binding}) var<uniform> frame: Frame;\n`;

module.exports = {
  COLOR,
  CONSTANTS,
  FRAME_BYTES,
  FRAME_STRUCT,
  FULLSCREEN,
  MATERIAL_BYTES,
  MESH_BINDINGS,
  MESH_STRUCTS,
  MESH_VERTEX,
  NOISE,
  OBJECT_BYTES,
  OCTAHEDRAL,
  RECONSTRUCT,
  frameBinding,
};
