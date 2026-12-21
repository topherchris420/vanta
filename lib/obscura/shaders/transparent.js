// Transparent surfaces, drawn forward over the lit picture after the
// opaque lighting, far to near, depth-tested against the G-buffer's depth
// and not writing it: window and cover glass, vitrines, and glows.
//
// A lit transparent surface takes the sun (one shadow-map tap), the lamps,
// the probe volume's diffuse light, and a Fresnel reflection: traced through
// the fixed triangles when it is smooth (glass), from the probes when it is
// rough. Colour is premultiplied: what it reflects is added whole, what it
// scatters is weighted by its opacity, and what lies behind shows through
// by the rest. Unlit materials (glows) add their own light.
const { BRDF, SPLIT_SUM } = require("./brdf");
const { COLOR, CONSTANTS, FRAME_STRUCT, MESH_BINDINGS, MESH_STRUCTS, MESH_VERTEX, NOISE, OCTAHEDRAL, frameBinding } = require("./common");
const { SURFACE_VERTEX } = require("./gbuffer");
const { HIT_SHADING, TEXTURED_HITS } = require("./hitShading");
const { LIGHT_STRUCT, LOCAL_LIGHTS } = require("./lightTypes");
const { PROBE_STRUCTS, PROBE_SAMPLING } = require("./probeSampling");
const { INDIRECT_AT_HIT } = require("./tracedScene");
const { SKY } = require("./sky");
const { TRACE } = require("./trace");

// Smoother than this, a transparent surface traces its reflection.
const TRACED_ROUGHNESS = 0.3;

const code = /* wgsl */ `
${FRAME_STRUCT}
${MESH_STRUCTS}
${LIGHT_STRUCT}
${PROBE_STRUCTS}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${MESH_BINDINGS}
@group(1) @binding(0) var colorMap: texture_2d<f32>;
@group(1) @binding(1) var normalMap: texture_2d<f32>;
@group(1) @binding(2) var roughnessMap: texture_2d<f32>;
@group(1) @binding(3) var metalnessMap: texture_2d<f32>;
@group(1) @binding(4) var emissiveMap: texture_2d<f32>;
@group(1) @binding(5) var materialSampler: sampler;
@group(2) @binding(0) var<storage, read> lights: array<Light>;
@group(2) @binding(1) var shadowMap: texture_depth_2d;
@group(2) @binding(2) var shadowSampler: sampler_comparison;
@group(2) @binding(3) var panorama: texture_2d<f32>;
@group(2) @binding(4) var linearSampler: sampler;
@group(2) @binding(5) var<uniform> gi: GiGrid;
@group(2) @binding(6) var<storage, read> probeStates: array<vec4f>;
@group(2) @binding(7) var irradianceAtlas: texture_2d<f32>;
@group(2) @binding(8) var distanceAtlas: texture_2d<f32>;
@group(2) @binding(9) var<storage, read> bvhNodes: array<BvhNode>;
@group(2) @binding(10) var<storage, read> trianglePositions: array<f32>;
@group(2) @binding(11) var<storage, read> triangleRecords: array<vec4u>;
@group(2) @binding(12) var<storage, read> capsules: array<vec4f>;
@group(2) @binding(13) var<storage, read> triangleSurfaces: array<vec4u>;
@group(2) @binding(14) var surfaceLayers: texture_2d_array<f32>;
@group(2) @binding(15) var surfaceSampler: sampler;
${MESH_VERTEX}
${SURFACE_VERTEX}

const TRACED_ROUGHNESS = ${TRACED_ROUGHNESS};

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

@fragment fn fs_transparent(in: VertexOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let m = materials[in.material];
  let uvMap = transformUv(m.mapRow0, m.mapRow1, in.uv);
  let colorSample = textureSample(colorMap, materialSampler, uvMap);
  let emissiveSample = textureSample(emissiveMap, materialSampler, uvMap).rgb;
  let tint = select(vec4f(1.0), in.color, m.flags.z != 0u);
  let base = m.baseColor * colorSample * tint;
  if (base.a < m.params.w) {
    discard;
  }
  let exposure = frame.time.w;
  let alpha = clamp(base.a, 0.0, 1.0);
  let unlit = m.flags.y == 1u;
  let emitted = m.emissive.rgb * emissiveSample + select(vec3f(0.0), base.rgb * m.emissive.w, unlit);
  if (unlit) {
    return vec4f(min(emitted * alpha * exposure, vec3f(60000.0)), alpha);
  }

  var s: Surface;
  s.position = in.world;
  s.view = normalize(frame.cameraPos.xyz - in.world);
  var n = normalize(in.normal);
  n = select(-n, n, front);
  if (dot(n, s.view) < 0.0) {
    n = -n;
  }
  s.normal = n;
  let metal = clamp(m.params.y, 0.0, 1.0);
  s.diffuse = base.rgb * (1.0 - metal);
  s.f0 = mix(vec3f(0.04), base.rgb, metal);
  s.roughness = clamp(m.params.x, 0.03, 1.0);
  s.clearcoat = 0.0;
  s.clearcoatRoughness = 0.0;
  s.sheen = 0.0;
  s.sheenColor = vec3f(0.0);

  // What the surface itself scatters (sun, lamps, bounced light), its
  // diffuse part only as much as it is opaque; what it reflects of the
  // lights, in full, as glass and a wet eye do.
  var diffuse = emitted;
  var specular = vec3f(0.0);
  let sun = frame.sunDir.xyz;
  if (dot(n, sun) > 0.0) {
    let clip = frame.sunViewProj * vec4f(in.world + n * 0.02, 1.0);
    let uv = clip.xy * vec2f(0.5, -0.5) + 0.5;
    var visible = 1.0;
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)) && clip.z < 1.0) {
      visible = textureSampleCompareLevel(shadowMap, shadowSampler, uv, clip.z);
    }
    let lobes = shadeSplit(s, sun, frame.sunDir.w);
    let arriving = frame.sunRadiance.rgb * visible;
    diffuse += lobes.diffuse * arriving;
    specular += lobes.specular * arriving;
  }
  for (var i = 0u; i < frame.counts.x; i++) {
    let lobes = localLightSplit(s, lights[i]);
    diffuse += lobes.diffuse;
    specular += lobes.specular;
  }
  var indirect = vec3f(frame.gi.y);
  if (frame.gi.x > 0.5) {
    indirect = sampleIrradiance(in.world, n, s.view);
  }
  diffuse += s.diffuse * indirect * frame.gi.w;

  // What it reflects.
  let nov = max(dot(n, s.view), 1e-4);
  let r = reflect(-s.view, n);
  var reflected = indirect;
  if (frame.gi.x > 0.5) {
    reflected = sampleIrradiance(in.world, r, s.view);
  }
  if (s.roughness < TRACED_ROUGHNESS && frame.gi.z > 0.5) {
    let origin = in.world + n * 0.01;
    let hit = traceRay(origin, r, 200.0);
    if (hit.found) {
      let chance = interleavedGradient(in.clip.xy + f32(frame.counts.y % 64u) * vec2f(5.588238, 2.3));
      reflected = shadeHit(hit, origin, r, chance, frame.extra.y);
    } else {
      reflected = skyRadiance(r, frame.extra.y, 0.0);
    }
  }
  let fresnel = envBrdf(s.f0, s.roughness, nov);
  let color = diffuse * alpha + specular + reflected * fresnel;
  let coverage = clamp(alpha + (1.0 - alpha) * luminance(fresnel), 0.0, 1.0);
  return vec4f(min(color * exposure, vec3f(60000.0)), coverage);
}
`;

module.exports = {
  code,
  TRACED_ROUGHNESS,
  entryPoints: [
    { stage: "vertex", name: "vs_static" },
    { stage: "vertex", name: "vs_skinned" },
    { stage: "fragment", name: "fs_transparent" },
  ],
  bindings: [
    [0, 0], [0, 1], [0, 2], [0, 3],
    [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5],
    [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8], [2, 9], [2, 10], [2, 11], [2, 12],
    [2, 13], [2, 14], [2, 15],
  ],
};
