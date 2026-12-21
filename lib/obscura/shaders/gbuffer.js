// The G-buffer: every opaque surface's material, written once per pixel so
// lighting runs once per pixel however many lights there are.
//
//   0 albedo    rgba8unorm-srgb  base colour (zero for unlit), a = sheen
//   1 normal    rgba16float      octahedral world normal, roughness, metalness
//   2 emissive  rgba16float      emitted radiance in nits, a = shading model
//   3 motion    rgba16float      screen motion since last frame (uv), clearcoat, clearcoat roughness
const { BEVEL, PRIMER } = require("./bevel");
const { INTERIOR_WGSL } = require("./interior");
const { CONSTANTS, FRAME_STRUCT, MESH_BINDINGS, MESH_STRUCTS, MESH_VERTEX, OCTAHEDRAL, frameBinding } = require("./common");

// The vertex stage every surface pass shares (the G-buffer, the
// transparent pass): world position, normal, UV, vertex colour, the
// current and previous clip positions for motion vectors, and the
// distances to rounded edges and their angles (shaders/bevel.js).
const SURFACE_VERTEX = /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
  @location(4) current: vec4f,
  @location(5) previous: vec4f,
  @location(6) @interpolate(flat) material: u32,
  @location(7) bevel: vec4f,
  @location(8) bend: vec4f,
}

fn emitVertex(o: Object, local: vec4f, previousLocal: vec4f, normal: vec3f, uv: vec2f, color: vec4f, bevel: vec4f, bend: vec4f) -> VertexOut {
  var out: VertexOut;
  let world = o.model * local;
  out.world = world.xyz;
  out.clip = frame.viewProj * world;
  out.current = frame.viewProjUnjittered * world;
  out.previous = frame.prevViewProj * (o.prevModel * previousLocal);
  out.normal = o.normal * normal;
  out.uv = uv;
  out.color = color;
  out.material = o.material;
  out.bevel = bevel;
  out.bend = bend;
  return out;
}

@vertex fn vs_static(in: VertexIn) -> VertexOut {
  let o = objects[in.instance];
  let p = vec4f(in.position, 1.0);
  return emitVertex(o, p, p, in.normal, in.uv, in.color, in.bevel, in.bend);
}

@vertex fn vs_skinned(in: VertexIn, s: SkinIn) -> VertexOut {
  let o = objects[in.instance];
  let skinned = skin(o, in.position, in.normal, s.joints, s.weights);
  return emitVertex(o, skinned.position, skinned.previous, skinned.normal, in.uv, in.color, in.bevel, in.bend);
}

fn transformUv(row0: vec4f, row1: vec4f, uv: vec2f) -> vec2f {
  let h = vec3f(uv, 1.0);
  return vec2f(dot(row0.xyz, h), dot(row1.xyz, h));
}
`;

const code = /* wgsl */ `
${FRAME_STRUCT}
${MESH_STRUCTS}
${CONSTANTS}
${OCTAHEDRAL}
${frameBinding(0, 0)}
${MESH_BINDINGS}
${BEVEL}
${INTERIOR_WGSL}
@group(1) @binding(0) var colorMap: texture_2d<f32>;
@group(1) @binding(1) var normalMap: texture_2d<f32>;
@group(1) @binding(2) var roughnessMap: texture_2d<f32>;
@group(1) @binding(3) var metalnessMap: texture_2d<f32>;
@group(1) @binding(4) var emissiveMap: texture_2d<f32>;
@group(1) @binding(5) var materialSampler: sampler;
${MESH_VERTEX}

${SURFACE_VERTEX}
struct GBuffer {
  @location(0) albedo: vec4f,
  @location(1) normal: vec4f,
  @location(2) emissive: vec4f,
  @location(3) motion: vec4f,
}


// Normal mapping without stored tangents: the cotangent frame of the
// surface's own position and texture derivatives (Schüler 2013).
fn perturb(n: vec3f, p: vec3f, uv: vec2f, mapped: vec3f) -> vec3f {
  let dp1 = dpdx(p);
  let dp2 = dpdy(p);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let dp2perp = cross(dp2, n);
  let dp1perp = cross(n, dp1);
  let t = dp2perp * duv1.x + dp1perp * duv2.x;
  let b = dp2perp * duv1.y + dp1perp * duv2.y;
  let scale = max(dot(t, t), dot(b, b));
  let frameScale = inverseSqrt(max(scale, 1e-20));
  let bent = normalize(mat3x3f(t * frameScale, b * frameScale, n) * mapped);
  return select(n, bent, scale > 1e-20 && all(bent == bent));
}

// Set for window materials' pipelines only (passes/gbuffer.js), so the
// room behind a window costs no other surface its registers.
override INTERIOR: bool = false;

@fragment fn fs_main(in: VertexOut, @builtin(front_facing) front: bool) -> GBuffer {
  let m = materials[in.material];
  let uvMap = transformUv(m.mapRow0, m.mapRow1, in.uv);
  let uvDetail = transformUv(m.detailRow0, m.detailRow1, in.uv);
  let colorSample = textureSample(colorMap, materialSampler, uvMap);
  let normalSample = textureSample(normalMap, materialSampler, uvDetail).xyz;
  let roughSample = textureSample(roughnessMap, materialSampler, uvDetail).g;
  let metalSample = textureSample(metalnessMap, materialSampler, uvDetail).b;
  let emissiveSample = textureSample(emissiveMap, materialSampler, uvMap).rgb;

  var n = normalize(in.normal);
  n = select(-n, n, front);
  let faceNormal = n;
  // Rounded edges first, then the surface's own relief on them.
  let footprint = frame.extra.y * length(in.world - frame.cameraPos.xyz);
  let rounded = bevelNormal(n, in.world, in.bevel, in.bend, m.surface.x, footprint);
  n = rounded.xyz;
  let mapped = vec3f((normalSample.xy * 2.0 - 1.0) * vec2f(m.params.z, m.sheenColor.w), normalSample.z * 2.0 - 1.0);
  n = perturb(n, in.world, uvDetail, mapped);

  let tint = select(vec4f(1.0), in.color, m.flags.z != 0u);
  let base = m.baseColor * colorSample * tint;
  if (base.a < m.params.w) {
    discard;
  }
  let unlit = m.flags.y == 1u;
  var albedo = base.rgb;
  var roughness = clamp(m.params.x * roughSample, 0.03, 1.0);
  if (chipped(in.world, rounded.w, m.surface.y)) {
    albedo = vec3f(${PRIMER.join(", ")});
    roughness = 0.65;
  }
  var emitted = m.emissive.rgb * emissiveSample + select(vec3f(0.0), base.rgb * m.emissive.w, unlit);
  // A window with a room behind it (shaders/interior.js): the room's light,
  // and the glass itself only reflects.
  if (INTERIOR && m.surface.z > 0.5 && in.color.a > 0.2) {
    emitted = m.emissive.rgb * interiorRoom(in.world, faceNormal, in.uv, in.color, emissiveSample.r);
    albedo = vec3f(0.0);
  }
  var out: GBuffer;
  out.albedo = vec4f(select(albedo, vec3f(0.0), unlit), m.coat.z);
  out.normal = vec4f(octEncode(n), roughness, clamp(m.params.y * metalSample, 0.0, 1.0));
  out.emissive = vec4f(min(emitted, vec3f(60000.0)), f32(m.flags.y));
  let motion = (in.current.xy / in.current.w - in.previous.xy / in.previous.w) * vec2f(0.5, -0.5);
  out.motion = vec4f(motion, m.coat.x, m.coat.y);
  return out;
}
`;

module.exports = {
  code,
  SURFACE_VERTEX,
  entryPoints: [
    { stage: "vertex", name: "vs_static" },
    { stage: "vertex", name: "vs_skinned" },
    { stage: "fragment", name: "fs_main" },
  ],
  bindings: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5]],
};
