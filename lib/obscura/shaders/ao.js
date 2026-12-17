// Screen-space ambient occlusion at half resolution: the small-scale
// shadowing (a chair leg on the floor, a book on a shelf) that the probes,
// half a metre apart, are too coarse to see. Applied to indirect light only.
//
// Each half-resolution pixel takes 12 points in the hemisphere over its
// surface, out to AO_RADIUS metres, and asks the depth buffer whether
// something stands between each point and the eye. Writes occlusion (1 =
// open) and the pixel's distance from the eye, which the lighting pass uses
// to upsample it without bleeding across edges.
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");

const AO_RADIUS = 0.6;
const AO_SAMPLES = 12;

const code = /* wgsl */ `
${FRAME_STRUCT}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var depthTex: texture_depth_2d;
@group(1) @binding(1) var normalTex: texture_2d<f32>;
@group(1) @binding(2) var aoOut: texture_storage_2d<rgba16float, write>;

const AO_RADIUS = ${AO_RADIUS};
const AO_SAMPLES = ${AO_SAMPLES}u;

fn tangentFrame(n: vec3f) -> mat3x3f {
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9);
  let t = normalize(cross(up, n));
  return mat3x3f(t, cross(n, t), n);
}

@compute @workgroup_size(8, 8) fn cs_ao(@builtin(global_invocation_id) id: vec3u) {
  let outSize = textureDimensions(aoOut);
  if (id.x >= outSize.x || id.y >= outSize.y) {
    return;
  }
  let size = textureDimensions(depthTex);
  let pixel = min(vec2i(id.xy) * 2, vec2i(size) - 1);
  let depth = textureLoad(depthTex, pixel, 0);
  if (depth <= 0.0) {
    textureStore(aoOut, vec2i(id.xy), vec4f(1.0, 1e4, 0.0, 1.0));
    return;
  }
  let uv = (vec2f(pixel) + 0.5) / vec2f(size);
  let world = worldFromDepth(uv, depth);
  let eye = frame.cameraPos.xyz;
  let distance = length(world - eye);
  let n = octDecode(textureLoad(normalTex, pixel, 0).xy);
  let basis = tangentFrame(n);
  let origin = world + n * 0.02;
  var open = 0.0;
  for (var i = 0u; i < AO_SAMPLES; i += 1u) {
    let r = random2(vec3u(id.xy, frame.counts.y * AO_SAMPLES + i));
    let phi = TAU * r.x;
    let sinTheta = sqrt(r.y);
    let dir = basis * vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, sqrt(1.0 - r.y));
    let scale = (f32(i) + 0.5) / f32(AO_SAMPLES);
    let point = origin + dir * AO_RADIUS * mix(0.08, 1.0, scale * scale);
    let clip = frame.viewProj * vec4f(point, 1.0);
    if (clip.w <= 0.0) {
      open += 1.0;
      continue;
    }
    let screen = (clip.xy / clip.w) * vec2f(0.5, -0.5) + 0.5;
    if (any(screen < vec2f(0.0)) || any(screen >= vec2f(1.0))) {
      open += 1.0;
      continue;
    }
    let tap = vec2i(screen * vec2f(size));
    let sceneDepth = textureLoad(depthTex, tap, 0);
    if (sceneDepth <= 0.0) {
      open += 1.0;
      continue;
    }
    let scene = worldFromDepth((vec2f(tap) + 0.5) / vec2f(size), sceneDepth);
    let blocked = length(scene - eye) < length(point - eye) - 0.03;
    // Something far in front of the surface is not occluding it.
    let reach = clamp(AO_RADIUS / max(length(scene - world), 1e-3), 0.0, 1.0);
    open += select(1.0, 1.0 - reach * reach, blocked);
  }
  let ao = clamp(open / f32(AO_SAMPLES), 0.0, 1.0);
  textureStore(aoOut, vec2i(id.xy), vec4f(ao, distance, 0.0, 1.0));
}
`;

module.exports = {
  code,
  AO_RADIUS,
  entryPoints: [{ stage: "compute", name: "cs_ao" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2]],
};
