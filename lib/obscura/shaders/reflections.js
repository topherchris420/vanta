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
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { MAX_ROUGHNESS } = require("./lighting");
const { TRACED_BINDINGS, TRACED_SCENE } = require("./tracedScene");

const code = /* wgsl */ `
${FRAME_STRUCT}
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
const MAX_ROUGHNESS = ${MAX_ROUGHNESS};
${TRACED_SCENE(2)}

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
    radiance = shadeHit(hit, origin, dir, chance, frame.extra.y * 2.0 + roughness * roughness);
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
  var around = 0.0;
  var counted = 0.0;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = textureLoad(rawTex, clamp(here + vec2i(x, y), vec2i(0), size - 1), 0);
      if (tap.a >= 0.0) {
        lo = min(lo, tap.rgb);
        hi = max(hi, tap.rgb);
        around += f32(x != 0 || y != 0) * luminance(tap.rgb);
        counted += f32(x != 0 || y != 0);
      }
    }
  }
  let full = vec2i(textureDimensions(motionTex));
  let pixel = min(here * 2, full - 1);
  let roughness = textureLoad(normalTex, pixel, 0).z;
  // On a rough surface a ray that chances on a lamp speaks for a wide lobe:
  // hold it to a few times what its neighbours saw, or it lands as a spark.
  let rough = smoothstep(0.08, 0.25, roughness);
  let limit = 1.0 / frame.time.w + 4.0 * around / max(counted, 1.0);
  let held = mix(1.0, min(1.0, limit / max(luminance(raw.rgb), 1e-6)), rough);
  let fresh = raw.rgb * held;
  let uv = (vec2f(pixel) + 0.5) / vec2f(full);
  let previous = uv - textureLoad(motionTex, pixel, 0).xy;
  var blend = 1.0;
  var history = vec3f(0.0);
  if (all(previous >= vec2f(0.0)) && all(previous < vec2f(1.0))) {
    let old = textureLoad(historyTex, vec2i(previous * vec2f(size)), 0);
    if (old.a >= 0.0 && abs(old.a - raw.a) < 0.05 * raw.a + 0.02) {
      // A camera at rest under a steady light has no stale history to fear,
      // and keeps a long one.
      let resting = f32(frame.counts.z) * smoothstep(0.5, 1.0, frame.post.z);
      history = mix(clamp(old.rgb, lo, hi), old.rgb, resting * rough);
      blend = mix(0.35, 0.1, clamp(roughness / MAX_ROUGHNESS, 0.0, 1.0)) * (1.0 - 0.7 * resting);
    }
  }
  textureStore(reflectionOut, here, vec4f(mix(history, fresh, blend), raw.a));
}
`;

module.exports = {
  code,
  entryPoints: [
    { stage: "compute", name: "cs_trace_reflections" },
    { stage: "compute", name: "cs_accumulate_reflections" },
  ],
  bindings: [
    [0, 0],
    [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7],
    ...TRACED_BINDINGS(2),
  ],
};
