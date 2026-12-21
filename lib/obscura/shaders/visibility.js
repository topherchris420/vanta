// Lamp shadows by ray tracing, as a ratio estimator (Heitz et al. 2018): the
// lighting pass shades every lamp analytically and without shadows, which is
// noise-free, then multiplies by how much of that light is visible here.
//
// Each pixel picks one lamp in proportion to what it gives the pixel
// unshadowed (U, summed over the lamps), traces one ray to a random point on
// it through the fixed triangles and the avatar's capsules, and writes the
// estimate of the shadowed sum, U x visible, next to U itself. Both are
// accumulated over frames (reprojected by the motion vectors, reset where
// the surface changed); the lighting pass filters them spatially and takes
// their ratio. Writes (U x visible, U, distance from the eye, frames).
const { BRDF } = require("./brdf");
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { LIGHT_STRUCT, LOCAL_LIGHTS } = require("./lightTypes");
const { PROBE_STRUCTS } = require("./probeSampling");
const { TRACE } = require("./trace");

const MAX_HISTORY = 12;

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
@group(1) @binding(4) var historyTex: texture_2d<f32>;
@group(1) @binding(5) var visibilityOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(0) var<uniform> gi: GiGrid;
@group(2) @binding(1) var<storage, read> bvhNodes: array<BvhNode>;
@group(2) @binding(2) var<storage, read> trianglePositions: array<f32>;
@group(2) @binding(3) var<storage, read> triangleRecords: array<vec4u>;
@group(2) @binding(4) var<storage, read> capsules: array<vec4f>;
@group(2) @binding(5) var<storage, read> lights: array<Light>;

const MAX_HISTORY = ${MAX_HISTORY}.0;

fn capsuleCount() -> u32 {
  return gi.update.z;
}

${TRACE}
${BRDF}
${LOCAL_LIGHTS}

fn uniformSphere(r: vec2f) -> vec3f {
  let z = 1.0 - 2.0 * r.x;
  let s = sqrt(max(0.0, 1.0 - z * z));
  let phi = TAU * r.y;
  return vec3f(cos(phi) * s, sin(phi) * s, z);
}

@compute @workgroup_size(8, 8) fn cs_visibility(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(depthTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let pixel = vec2i(id.xy);
  let depth = textureLoad(depthTex, pixel, 0);
  if (depth <= 0.0) {
    textureStore(visibilityOut, pixel, vec4f(0.0, 0.0, 1e4, 0.0));
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let world = worldFromDepth(uv, depth);
  let distance = length(world - frame.cameraPos.xyz);
  let albedoSample = textureLoad(albedoTex, pixel, 0);
  let normalSample = textureLoad(normalTex, pixel, 0);
  let metal = normalSample.w;
  var s: Surface;
  s.position = world;
  s.normal = octDecode(normalSample.xy);
  s.view = normalize(frame.cameraPos.xyz - world);
  s.diffuse = albedoSample.rgb * (1.0 - metal);
  s.f0 = mix(vec3f(0.04), albedoSample.rgb, metal);
  s.roughness = normalSample.z;
  s.clearcoat = 0.0;
  s.clearcoatRoughness = 0.0;
  s.sheen = 0.0;
  s.sheenColor = vec3f(0.0);

  var total = 0.0;
  let count = frame.counts.x;
  for (var i = 0u; i < count; i += 1u) {
    total += luminance(localLight(s, lights[i]));
  }
  var estimate = vec2f(0.0);
  if (total > 0.0) {
    let r = random2(vec3u(id.xy, frame.counts.y));
    var pick = r.x * total;
    var chosen = 0u;
    for (var i = 0u; i < count; i += 1u) {
      let share = luminance(localLight(s, lights[i]));
      chosen = i;
      if (pick < share) {
        break;
      }
      pick -= share;
    }
    let light = lights[chosen];
    let point = light.position.xyz + uniformSphere(random2(vec3u(id.yx, frame.counts.y + 977u))) * light.color.w;
    let toLight = point - world;
    let d = length(toLight);
    let origin = world + s.normal * max(0.01, distance * 0.002);
    let blocked = shadowRay(origin, toLight / d, max(d - light.color.w - 0.01, 0.0));
    estimate = vec2f(select(total, 0.0, blocked), total);
  }

  // Last frame's answer here, if the same surface was there.
  let motion = textureLoad(motionTex, pixel, 0).xy;
  let previous = uv - motion;
  var history = vec4f(0.0);
  if (all(previous >= vec2f(0.0)) && all(previous < vec2f(1.0))) {
    history = textureLoad(historyTex, vec2i(previous * vec2f(size)), 0);
    if (abs(history.z - distance) > 0.05 * distance + 0.02) {
      history = vec4f(0.0);
    }
  }
  let frames = min(history.w + 1.0, MAX_HISTORY);
  let blended = mix(history.xy, estimate, 1.0 / frames);
  textureStore(visibilityOut, pixel, vec4f(blended, distance, frames));
}
`;

module.exports = {
  code,
  entryPoints: [{ stage: "compute", name: "cs_visibility" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5]],
};
