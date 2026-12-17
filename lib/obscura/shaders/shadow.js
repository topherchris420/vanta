// Depth from the sun: one map fitted to the studio as the sun sees it.
// Alpha-tested materials (leaves) get a fragment stage that discards.
const { FRAME_STRUCT, MESH_BINDINGS, MESH_STRUCTS, MESH_VERTEX, frameBinding } = require("./common");

const code = /* wgsl */ `
${FRAME_STRUCT}
${MESH_STRUCTS}
${frameBinding(0, 0)}
${MESH_BINDINGS}
@group(1) @binding(0) var colorMap: texture_2d<f32>;
@group(1) @binding(5) var materialSampler: sampler;
${MESH_VERTEX}

struct ShadowOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) material: u32,
}

fn shadowVertex(o: Object, local: vec4f, uv: vec2f) -> ShadowOut {
  var out: ShadowOut;
  out.clip = frame.sunViewProj * (o.model * local);
  out.uv = uv;
  out.material = o.material;
  return out;
}

@vertex fn vs_shadow_static(in: VertexIn) -> ShadowOut {
  return shadowVertex(objects[in.instance], vec4f(in.position, 1.0), in.uv);
}

@vertex fn vs_shadow_skinned(in: VertexIn, s: SkinIn) -> ShadowOut {
  let o = objects[in.instance];
  return shadowVertex(o, skin(o, in.position, in.normal, s.joints, s.weights).position, in.uv);
}

@fragment fn fs_shadow_alpha(in: ShadowOut) {
  let m = materials[in.material];
  let uv = vec2f(dot(m.mapRow0.xyz, vec3f(in.uv, 1.0)), dot(m.mapRow1.xyz, vec3f(in.uv, 1.0)));
  let alpha = m.baseColor.a * textureSample(colorMap, materialSampler, uv).a;
  if (alpha < m.params.w) {
    discard;
  }
}
`;

module.exports = {
  code,
  entryPoints: [
    { stage: "vertex", name: "vs_shadow_static" },
    { stage: "vertex", name: "vs_shadow_skinned" },
    { stage: "fragment", name: "fs_shadow_alpha" },
  ],
  bindings: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 5]],
};
