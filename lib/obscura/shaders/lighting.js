// Deferred lighting: one compute invocation per pixel reads the G-buffer and
// writes radiance (nits x exposure) into the lit buffer.
//
// Sun: through the fitted shadow map with percentage-closer soft shadows
// sized by the sun's real angular radius. Lamps: analytic, with three.js's
// distance falloff and spot cone, highlights widened by the lamp's size.
// Lamp shadows come from shaders/visibility.js: a traced, accumulated ratio,
// filtered here across neighbours that share the surface. Indirect light
// comes from the probe volume when it is ready (frame.gi.x), otherwise from
// a flat ambient (frame.gi.y nits), and is darkened by the half-resolution
// ambient occlusion (shaders/ao.js). Its diffuse half is scaled by
// frame.gi.w: 0 when the visitor asks for direct light only. Its specular half, for surfaces
// smoother than MAX_ROUGHNESS, is the traced reflection (shaders/
// reflections.js, once the scene is traced: frame.gi.z), filtered here as
// wide as the roughness; rougher surfaces, and any pixel the reflection
// pass left out, read the probes along the reflected direction. Either way
// it is weighted by the split-sum DFG.
const { BRDF, SPLIT_SUM } = require("./brdf");
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { PROBE_STRUCTS, PROBE_SAMPLING } = require("./probeSampling");
const { SKY } = require("./sky");
const { SKIN_IOR_F0 } = require("../skin");

// Smoother than this, specular light is traced (shaders/reflections.js).
const MAX_ROUGHNESS = 0.55;

const LIGHT_STRUCT = /* wgsl */ `
struct Light {
  position: vec4f,
  color: vec4f,
  direction: vec4f,
  params: vec4f,
}
`;

// 16 points of a Poisson disc in the unit circle.
const POISSON = /* wgsl */ `
const POISSON = array<vec2f, 16>(
  vec2f(-0.94201624, -0.39906216), vec2f(0.94558609, -0.76890725), vec2f(-0.09418410, -0.92938870), vec2f(0.34495938, 0.29387760),
  vec2f(-0.91588581, 0.45771432), vec2f(-0.81544232, -0.87912464), vec2f(-0.38277543, 0.27676845), vec2f(0.97484398, 0.75648379),
  vec2f(0.44323325, -0.97511554), vec2f(0.53742981, -0.47373420), vec2f(-0.26496911, -0.41893023), vec2f(0.79197514, 0.19090188),
  vec2f(-0.24188840, 0.99706507), vec2f(-0.81409955, 0.91437590), vec2f(0.19984126, 0.78641367), vec2f(0.14383161, -0.14100790)
);
`;

// frame.shadowSize: shadow frustum width and height in metres, depth range
// in metres, texel size in metres. frame.sunDir.w: tan(sun angular radius).
const SUN_SHADOW = /* wgsl */ `
fn sunShadow(world: vec3f, n: vec3f, pixel: vec2f) -> f32 {
  let texel = frame.shadowSize.w;
  let p = world + n * texel * 2.0 + frame.sunDir.xyz * texel;
  let clip = frame.sunViewProj * vec4f(p, 1.0);
  let uv = clip.xy * vec2f(0.5, -0.5) + 0.5;
  let z = clip.z;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || z >= 1.0) {
    return 1.0;
  }
  let dims = vec2f(textureDimensions(shadowMap));
  let metresPerUv = frame.shadowSize.xy;
  let angle = interleavedGradient(pixel + f32(frame.counts.y % 64u) * vec2f(5.588238, 2.3)) * TAU;
  let rotation = mat2x2f(cos(angle), sin(angle), -sin(angle), cos(angle));
  // Look for occluders as far as a 12 m distant one could blur the edge.
  let search = (12.0 * 2.0 * frame.sunDir.w) / metresPerUv;
  var blockers = 0.0;
  var count = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let offset = rotation * POISSON[i] * search;
    let texelPos = vec2i(clamp((uv + offset) * dims, vec2f(0.0), dims - 1.0));
    let d = textureLoad(shadowMap, texelPos, 0);
    if (d < z) {
      blockers += d;
      count += 1.0;
    }
  }
  if (count < 0.5) {
    return 1.0;
  }
  let gap = max(z - blockers / count, 0.0) * frame.shadowSize.z;
  let penumbra = max(gap * 2.0 * frame.sunDir.w / metresPerUv, 1.5 / dims);
  var lit = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let offset = rotation * POISSON[i] * penumbra;
    lit += textureSampleCompareLevel(shadowMap, shadowSampler, uv + offset, z);
  }
  return lit / 16.0;
}
`;

// Three.js's punctual light falloff, so the studio's lamps keep their reach.
const LOCAL_LIGHTS = /* wgsl */ `
fn lightFalloff(light: Light, toLight: vec3f) -> f32 {
  let d = length(toLight);
  var falloff = 1.0 / max(pow(d, light.params.y), 0.01);
  let range = light.position.w;
  if (range > 0.0) {
    let r = clamp(1.0 - pow(d / range, 4.0), 0.0, 1.0);
    falloff *= r * r;
  }
  if (light.params.z > 0.5) {
    let cosAngle = dot(-toLight / d, light.direction.xyz);
    falloff *= smoothstep(light.direction.w, light.params.x, cosAngle);
  }
  return falloff;
}

fn localLight(s: Surface, light: Light) -> vec3f {
  let toLight = light.position.xyz - s.position;
  let d = length(toLight);
  let falloff = lightFalloff(light, toLight);
  if (falloff <= 0.0) {
    return vec3f(0.0);
  }
  return shade(s, toLight / d, light.color.w / (2.0 * d)) * light.color.rgb * falloff;
}

fn localLightSplit(s: Surface, light: Light) -> Lobes {
  var lobes: Lobes;
  let toLight = light.position.xyz - s.position;
  let d = length(toLight);
  let falloff = lightFalloff(light, toLight);
  if (falloff <= 0.0) {
    return lobes;
  }
  lobes = shadeSplit(s, toLight / d, light.color.w / (2.0 * d));
  let arriving = light.color.rgb * falloff;
  lobes.diffuse *= arriving;
  lobes.specular *= arriving;
  return lobes;
}
`;

// The lamp visibility, filtered: U-weighted over a sparse 5 x 5 of
// neighbours on the same surface (normal and distance alike), then the
// ratio. And the ambient occlusion, upsampled the same way.
const SCREEN_FILTERS = /* wgsl */ `
fn lampVisibility(pixel: vec2i, n: vec3f, distance: f32) -> f32 {
  let size = vec2i(textureDimensions(visibilityTex));
  var sum = vec2f(0.0);
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = clamp(pixel + vec2i(x, y) * 2, vec2i(0), size - 1);
      let v = textureLoad(visibilityTex, tap, 0);
      let tapNormal = octDecode(textureLoad(normalTex, tap, 0).xy);
      let facing = pow(max(dot(n, tapNormal), 0.0), 8.0);
      let near = exp(-abs(v.z - distance) / (0.03 * distance + 0.01));
      sum += v.xy * facing * near;
    }
  }
  return select(1.0, clamp(sum.x / sum.y, 0.0, 1.0), sum.y > 1e-6);
}

// The traced reflection at a pixel: the half-resolution answers around it
// on the same surface, over a footprint that widens with roughness. w = 0:
// nothing traced here.
fn tracedReflection(pixel: vec2i, n: vec3f, distance: f32, roughness: f32) -> vec4f {
  let size = vec2i(textureDimensions(reflectionTex));
  let full = vec2i(textureDimensions(normalTex));
  let centre = pixel / 2;
  let spread = roughness / MAX_ROUGHNESS * 2.0;
  var sum = vec3f(0.0);
  var weight = 0.0;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let offset = vec2f(f32(x), f32(y));
      let tap = clamp(centre + vec2i(round(offset * spread)), vec2i(0), size - 1);
      let r = textureLoad(reflectionTex, tap, 0);
      if (r.a < 0.0) {
        continue;
      }
      let tapNormal = octDecode(textureLoad(normalTex, min(tap * 2, full - 1), 0).xy);
      let facing = pow(max(dot(n, tapNormal), 0.0), 16.0);
      let near = exp(-abs(r.a - distance) / (0.03 * distance + 0.01));
      let w = facing * near * exp(-0.5 * dot(offset, offset)) + 1e-6 * f32(x == 0 && y == 0);
      sum += r.rgb * w;
      weight += w;
    }
  }
  if (weight <= 1e-5) {
    return vec4f(0.0);
  }
  return vec4f(sum / weight, 1.0);
}

// Specular light from the probes: their irradiance along the reflected
// direction, leaning toward the normal as the lobe widens (Lagarde's
// dominant direction), as radiance.
fn probeSpecular(p: vec3f, n: vec3f, v: vec3f, roughness: f32) -> vec3f {
  if (frame.gi.x < 0.5) {
    return vec3f(frame.gi.y);
  }
  let r = reflect(-v, n);
  let lean = (1.0 - roughness) * (sqrt(1.0 - roughness) + roughness);
  return sampleIrradiance(p, normalize(mix(n, r, lean)), v) / PI;
}

// Specular light arriving at a surface of this roughness: traced where it
// can be, the probes where it cannot, blended across the boundary.
fn specularLight(pixel: vec2i, s: Surface, distance: f32, roughness: f32) -> vec3f {
  let probes = probeSpecular(s.position, s.normal, s.view, roughness);
  if (frame.gi.z < 0.5 || roughness >= MAX_ROUGHNESS) {
    return probes;
  }
  let traced = tracedReflection(pixel, s.normal, distance, roughness);
  if (traced.w <= 0.0) {
    return probes;
  }
  return mix(traced.rgb, probes, smoothstep(MAX_ROUGHNESS - 0.1, MAX_ROUGHNESS, roughness));
}

fn ambientOcclusion(pixel: vec2i, distance: f32) -> f32 {
  let size = vec2i(textureDimensions(aoTex));
  let centre = pixel / 2;
  var sum = 0.0;
  var weight = 0.0;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = textureLoad(aoTex, clamp(centre + vec2i(x, y), vec2i(0), size - 1), 0);
      let w = exp(-abs(tap.y - distance) / (0.03 * distance + 0.01)) + 1e-4;
      sum += tap.x * w;
      weight += w;
    }
  }
  return sum / weight;
}
`;

const code = /* wgsl */ `
${FRAME_STRUCT}
${LIGHT_STRUCT}
${PROBE_STRUCTS}
${CONSTANTS}
const SKIN_F0 = ${SKIN_IOR_F0};
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var albedoTex: texture_2d<f32>;
@group(1) @binding(1) var normalTex: texture_2d<f32>;
@group(1) @binding(2) var emissiveTex: texture_2d<f32>;
@group(1) @binding(3) var motionTex: texture_2d<f32>;
@group(1) @binding(4) var depthTex: texture_depth_2d;
@group(1) @binding(5) var litOut: texture_storage_2d<rgba16float, write>;
// Skin's diffuse light over the root of its albedo, a = 1 on skin, for the
// skin pass (shaders/skin.js) to scatter and put back.
@group(1) @binding(6) var skinOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(0) var<storage, read> lights: array<Light>;
@group(2) @binding(1) var shadowMap: texture_depth_2d;
@group(2) @binding(2) var shadowSampler: sampler_comparison;
@group(2) @binding(3) var panorama: texture_2d<f32>;
@group(2) @binding(4) var linearSampler: sampler;
@group(3) @binding(0) var<uniform> gi: GiGrid;
@group(3) @binding(1) var<storage, read> probeStates: array<vec4f>;
@group(3) @binding(2) var irradianceAtlas: texture_2d<f32>;
@group(3) @binding(3) var distanceAtlas: texture_2d<f32>;
@group(3) @binding(4) var aoTex: texture_2d<f32>;
@group(3) @binding(5) var visibilityTex: texture_2d<f32>;
@group(3) @binding(6) var reflectionTex: texture_2d<f32>;
const MAX_ROUGHNESS = ${MAX_ROUGHNESS};
${POISSON}
${BRDF}
${SPLIT_SUM}
${SKY}
${SUN_SHADOW}
${LOCAL_LIGHTS}
${PROBE_SAMPLING}
${SCREEN_FILTERS}

@compute @workgroup_size(8, 8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(depthTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let pixel = vec2i(id.xy);
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let depth = textureLoad(depthTex, pixel, 0);
  let exposure = frame.time.w;
  if (depth <= 0.0) {
    let far = worldFromDepth(uv, 1e-7);
    let sky = skyRadiance(far - frame.cameraPos.xyz, frame.extra.y, 0.0);
    textureStore(litOut, pixel, vec4f(min(sky * exposure, vec3f(60000.0)), 0.0));
    textureStore(skinOut, pixel, vec4f(0.0));
    return;
  }
  let albedoSample = textureLoad(albedoTex, pixel, 0);
  let normalSample = textureLoad(normalTex, pixel, 0);
  let emissive = textureLoad(emissiveTex, pixel, 0);
  let motion = textureLoad(motionTex, pixel, 0);
  let world = worldFromDepth(uv, depth);
  let metal = normalSample.w;
  var s: Surface;
  s.position = world;
  s.normal = octDecode(normalSample.xy);
  s.view = normalize(frame.cameraPos.xyz - world);
  s.diffuse = albedoSample.rgb * (1.0 - metal);
  s.f0 = mix(vec3f(0.04), albedoSample.rgb, metal);
  s.roughness = normalSample.z;
  s.clearcoat = motion.z;
  s.clearcoatRoughness = motion.w;
  s.sheen = albedoSample.a;
  s.sheenColor = albedoSample.rgb;

  // The G-buffer's shading model: 0 lit, 1 unlit, 2 skin.
  let shading = u32(round(emissive.a));
  let isSkin = shading == 2u;
  if (isSkin) {
    s.skin = 1.0;
    s.f0 = vec3f(SKIN_F0);
  }
  var radiance = emissive.rgb;
  var diffuse = vec3f(0.0);
  if (shading != 1u) {
    let sun = frame.sunDir.xyz;
    if (dot(s.normal, sun) > 0.0 && frame.sunRadiance.x + frame.sunRadiance.y + frame.sunRadiance.z > 0.0) {
      let visible = sunShadow(world, s.normal, vec2f(id.xy));
      let lobes = shadeSplit(s, sun, frame.sunDir.w);
      let arriving = frame.sunRadiance.rgb * visible;
      radiance += (lobes.diffuse + lobes.specular) * arriving;
      diffuse += lobes.diffuse * arriving;
    }
    var lampsDiffuse = vec3f(0.0);
    var lampsSpecular = vec3f(0.0);
    for (var i = 0u; i < frame.counts.x; i++) {
      let lobes = localLightSplit(s, lights[i]);
      lampsDiffuse += lobes.diffuse;
      lampsSpecular += lobes.specular;
    }
    let distance = length(world - frame.cameraPos.xyz);
    if (frame.counts.x > 0u) {
      let visible = lampVisibility(pixel, s.normal, distance);
      lampsDiffuse *= visible;
      lampsSpecular *= visible;
    }
    radiance += lampsDiffuse + lampsSpecular;
    diffuse += lampsDiffuse;
    var indirect = vec3f(frame.gi.y);
    if (frame.gi.x > 0.5) {
      indirect = sampleIrradiance(world, s.normal, s.view);
    }
    let nov = max(dot(s.normal, s.view), 1e-4);
    let indirectDiffuse = s.diffuse * indirect * frame.gi.w;
    var bounced = indirectDiffuse + specularLight(pixel, s, distance, s.roughness) * envBrdf(s.f0, s.roughness, nov);
    if (s.clearcoat > 0.0) {
      let coat = envBrdf(vec3f(0.04), s.clearcoatRoughness, nov).x * s.clearcoat;
      bounced = bounced * (1.0 - coat) + specularLight(pixel, s, distance, s.clearcoatRoughness) * coat;
    }
    let occlusion = ambientOcclusion(pixel, distance);
    radiance += bounced * occlusion;
    diffuse = (diffuse + indirectDiffuse) * occlusion;
  }
  if (isSkin) {
    // The diffuse light leaves the picture for the skin pass, as light
    // under the albedo's root; the other root goes on after the scatter.
    radiance = max(radiance - diffuse, vec3f(0.0));
    let root = sqrt(max(s.diffuse, vec3f(1e-4)));
    textureStore(skinOut, pixel, vec4f(min(diffuse / root * exposure, vec3f(60000.0)), 1.0));
  } else {
    textureStore(skinOut, pixel, vec4f(0.0));
  }
  textureStore(litOut, pixel, vec4f(min(radiance * exposure, vec3f(60000.0)), 1.0));
}
`;

module.exports = {
  code,
  LIGHT_STRUCT,
  LOCAL_LIGHTS,
  MAX_ROUGHNESS,
  POISSON,
  SUN_SHADOW,
  entryPoints: [{ stage: "compute", name: "cs_main" }],
  bindings: [
    [0, 0],
    [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6],
    [2, 0], [2, 1], [2, 2], [2, 3], [2, 4],
    [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6],
  ],
};
