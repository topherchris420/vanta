// Irradiance probes: the bounced light. A lattice of probes (probes.js gives
// the layout) each traces rays through the scene, lights what they hit (the
// sun through its shadow map, one lamp chosen by its share with a shadow
// ray, emission, and the probes' own last answer for the further bounces),
// and blends the result into two octahedral maps: irradiance (8 x 8) and
// the mean and mean square of the distance to the nearest surface (16 x 16),
// which keep light from leaking through walls. Probes inside geometry move
// out of it, or are switched off. A rotating share of probes updates each
// frame.
//
// Order each frame: cs_trace, cs_blend_irradiance, cs_blend_distance,
// cs_write_irradiance, cs_write_distance, cs_classify.
const { BRDF } = require("./brdf");
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, frameBinding } = require("./common");
const { LIGHT_STRUCT, LOCAL_LIGHTS } = require("./lighting");
const { SKY } = require("./sky");
const { TRACE } = require("./trace");
const { PROBE_STRUCTS, PROBE_SAMPLING } = require("./probeSampling");

const IRRADIANCE_INTERIOR = 8;
const DISTANCE_INTERIOR = 16;

const code = /* wgsl */ `
${FRAME_STRUCT}
${LIGHT_STRUCT}
${PROBE_STRUCTS}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
@group(1) @binding(0) var<uniform> gi: GiGrid;
@group(1) @binding(1) var<storage, read> bvhNodes: array<BvhNode>;
@group(1) @binding(2) var<storage, read> trianglePositions: array<f32>;
@group(1) @binding(3) var<storage, read> triangleRecords: array<vec4u>;
@group(1) @binding(4) var<storage, read> capsules: array<vec4f>;
@group(1) @binding(5) var<storage, read_write> probeStates: array<vec4f>;
@group(1) @binding(6) var<storage, read_write> rays: array<vec4f>;
@group(1) @binding(7) var<storage, read_write> scratch: array<vec4f>;
@group(1) @binding(8) var<storage, read> lights: array<Light>;
@group(2) @binding(0) var irradianceAtlas: texture_2d<f32>;
@group(2) @binding(1) var distanceAtlas: texture_2d<f32>;
@group(2) @binding(2) var irradianceOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(3) var distanceOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(4) var linearSampler: sampler;
@group(2) @binding(5) var shadowMap: texture_depth_2d;
@group(2) @binding(6) var shadowSampler: sampler_comparison;
@group(2) @binding(7) var panorama: texture_2d<f32>;

const IRRADIANCE_INTERIOR = ${IRRADIANCE_INTERIOR}u;
const DISTANCE_INTERIOR = ${DISTANCE_INTERIOR}u;

fn capsuleCount() -> u32 {
  return gi.update.z;
}

${TRACE}
${BRDF}
${LOCAL_LIGHTS}
${SKY}
${PROBE_SAMPLING}

fn sphericalFibonacci(i: u32, n: u32) -> vec3f {
  let phi = TAU * fract(f32(i) / 1.618033988749895);
  let cosTheta = 1.0 - (2.0 * f32(i) + 1.0) / f32(n);
  let sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
  return vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);
}

fn probeRayDirection(ray: u32) -> vec3f {
  return normalize((gi.rotation * vec4f(sphericalFibonacci(ray, gi.atlas.w), 0.0)).xyz);
}

fn probeOfSlot(slot: u32) -> u32 {
  return (gi.update.x + slot) % gi.counts.w;
}

// Lux from the sun on a surface at p facing n, through the shadow map.
fn sunIrradianceAt(p: vec3f, n: vec3f) -> vec3f {
  let ndl = dot(n, frame.sunDir.xyz);
  if (ndl <= 0.0) {
    return vec3f(0.0);
  }
  let clip = frame.sunViewProj * vec4f(p + n * 0.04 + frame.sunDir.xyz * 0.02, 1.0);
  let uv = clip.xy * vec2f(0.5, -0.5) + 0.5;
  var visible = 1.0;
  if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)) && clip.z < 1.0) {
    visible = textureSampleCompareLevel(shadowMap, shadowSampler, uv, clip.z);
  }
  return frame.sunRadiance.rgb * ndl * visible;
}

fn lampIrradiance(light: Light, p: vec3f, n: vec3f) -> vec3f {
  let toLight = light.position.xyz - p;
  let falloff = lightFalloff(light, toLight);
  return light.color.rgb * falloff * max(dot(n, normalize(toLight)), 0.0);
}

// Lux from the lamps: one lamp, chosen in proportion to what it would give
// unshadowed, behind one shadow ray, scaled by the odds of choosing it.
fn lampIrradianceAt(p: vec3f, n: vec3f, chance: f32) -> vec3f {
  let count = frame.counts.x;
  var total = 0.0;
  for (var i = 0u; i < count; i += 1u) {
    total += luminance(lampIrradiance(lights[i], p, n));
  }
  if (total <= 0.0) {
    return vec3f(0.0);
  }
  var pick = chance * total;
  var chosen = 0u;
  var share = 0.0;
  for (var i = 0u; i < count; i += 1u) {
    share = luminance(lampIrradiance(lights[i], p, n));
    chosen = i;
    if (pick < share) {
      break;
    }
    pick -= share;
  }
  if (share <= 0.0) {
    return vec3f(0.0);
  }
  let light = lights[chosen];
  let toLight = light.position.xyz - p;
  let d = length(toLight);
  if (shadowRay(p + n * 0.02, toLight / d, max(d - light.color.w - 0.02, 0.0))) {
    return vec3f(0.0);
  }
  return lampIrradiance(light, p, n) * (total / share);
}

@compute @workgroup_size(64) fn cs_trace(@builtin(global_invocation_id) id: vec3u) {
  let perProbe = gi.atlas.w;
  if (id.x >= gi.update.y * perProbe) {
    return;
  }
  let slot = id.x / perProbe;
  let ray = id.x % perProbe;
  let index = probeOfSlot(slot);
  let origin = probeWorldPosition(index);
  let dir = probeRayDirection(ray);
  let hit = traceRay(origin, dir, gi.origin.w);
  var radiance = vec3f(0.0);
  var distance = gi.origin.w;
  if (!hit.found) {
    radiance = skyRadiance(dir, 0.35, 4.0);
  } else if (!hit.front && !triangleDoubleSided(hit.triangle)) {
    // Inside something: dark, and a shortened distance so the probe's
    // visibility keeps its light in.
    distance = -hit.t * 0.2;
  } else {
    let p = origin + dir * hit.t;
    var n = triangleNormal(hit.triangle);
    if (dot(n, dir) > 0.0) {
      n = -n;
    }
    let albedo = triangleAlbedo(hit.triangle) * gi.params.w;
    let chance = random2(vec3u(id.x, frame.counts.y, 7u)).x;
    let direct = sunIrradianceAt(p, n) + lampIrradianceAt(p, n, chance);
    radiance = triangleEmissive(hit.triangle) + albedo * (direct / PI + sampleIrradiance(p, n, -dir));
    distance = hit.t;
  }
  rays[id.x] = vec4f(min(radiance, vec3f(65000.0)), distance);
}

fn hysteresisFor(index: u32, fresh: f32, old: f32) -> f32 {
  if (probeStates[index].w == 0.0) {
    return 0.0;
  }
  // A big change (a lamp switched, night falling) is followed quickly.
  let change = abs(fresh - old) / max(max(fresh, old), 1e-3);
  return gi.params.x * (1.0 - 0.5 * smoothstep(gi.params.y, 1.0, change));
}

fn tileCorner(index: u32, interior: u32) -> vec2u {
  let tile = interior + 2u;
  return vec2u((index % gi.atlas.x) * tile, (index / gi.atlas.x) * tile);
}

@compute @workgroup_size(8, 8) fn cs_blend_irradiance(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let slot = group.x;
  if (slot >= gi.update.y) {
    return;
  }
  let index = probeOfSlot(slot);
  let texelDir = octDecode((vec2f(local.xy) + 0.5) / f32(IRRADIANCE_INTERIOR) * 2.0 - 1.0);
  let perProbe = gi.atlas.w;
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var r = 0u; r < perProbe; r += 1u) {
    let ray = rays[slot * perProbe + r];
    if (ray.w < 0.0) {
      continue;
    }
    let w = max(dot(texelDir, probeRayDirection(r)), 0.0);
    sum += ray.rgb * w;
    total += w;
  }
  let fresh = select(vec3f(0.0), sum / total, total > 1e-4);
  let old = textureLoad(irradianceAtlas, tileCorner(index, IRRADIANCE_INTERIOR) + 1u + local.xy, 0).rgb;
  let h = hysteresisFor(index, luminance(fresh), luminance(old));
  scratch[slot * IRRADIANCE_INTERIOR * IRRADIANCE_INTERIOR + local.y * IRRADIANCE_INTERIOR + local.x] = vec4f(mix(fresh, old, h), 1.0);
}

@compute @workgroup_size(16, 16) fn cs_blend_distance(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let slot = group.x;
  if (slot >= gi.update.y) {
    return;
  }
  let index = probeOfSlot(slot);
  let texelDir = octDecode((vec2f(local.xy) + 0.5) / f32(DISTANCE_INTERIOR) * 2.0 - 1.0);
  let perProbe = gi.atlas.w;
  let longest = length(gi.spacing.xyz) * 1.5;
  var sum = vec2f(0.0);
  var total = 0.0;
  for (var r = 0u; r < perProbe; r += 1u) {
    let d = min(abs(rays[slot * perProbe + r].w), longest);
    let w = pow(max(dot(texelDir, probeRayDirection(r)), 0.0), gi.params.z);
    sum += vec2f(d, d * d) * w;
    total += w;
  }
  let fresh = select(vec2f(longest, longest * longest), sum / total, total > 1e-4);
  let old = textureLoad(distanceAtlas, tileCorner(index, DISTANCE_INTERIOR) + 1u + local.xy, 0).xy;
  let h = select(gi.params.x, 0.0, probeStates[index].w == 0.0);
  scratch[gi.update.w + slot * DISTANCE_INTERIOR * DISTANCE_INTERIOR + local.y * DISTANCE_INTERIOR + local.x] = vec4f(mix(fresh, old, h), 0.0, 1.0);
}

// The interior texel a tile texel copies: itself inside, the octahedral
// neighbour across the edge on the one-texel border.
fn borderSource(texel: vec2u, interior: u32) -> vec2u {
  var x = i32(texel.x) - 1;
  var y = i32(texel.y) - 1;
  let n = i32(interior);
  if (x < 0 || x >= n) {
    y = n - 1 - y;
    x = clamp(x, 0, n - 1);
  }
  if (y < 0 || y >= n) {
    x = n - 1 - x;
    y = clamp(y, 0, n - 1);
  }
  return vec2u(u32(x), u32(y));
}

@compute @workgroup_size(10, 10) fn cs_write_irradiance(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let slot = group.x;
  if (slot >= gi.update.y) {
    return;
  }
  let index = probeOfSlot(slot);
  let source = borderSource(local.xy, IRRADIANCE_INTERIOR);
  let value = scratch[slot * IRRADIANCE_INTERIOR * IRRADIANCE_INTERIOR + source.y * IRRADIANCE_INTERIOR + source.x];
  textureStore(irradianceOut, tileCorner(index, IRRADIANCE_INTERIOR) + local.xy, value);
}

@compute @workgroup_size(18, 9) fn cs_write_distance(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let slot = group.x;
  if (slot >= gi.update.y) {
    return;
  }
  let index = probeOfSlot(slot);
  for (var half = 0u; half < 2u; half += 1u) {
    let texel = vec2u(local.x, local.y + half * 9u);
    let source = borderSource(texel, DISTANCE_INTERIOR);
    let value = scratch[gi.update.w + slot * DISTANCE_INTERIOR * DISTANCE_INTERIOR + source.y * DISTANCE_INTERIOR + source.x];
    textureStore(distanceOut, tileCorner(index, DISTANCE_INTERIOR) + texel, value);
  }
}

// Move a probe out of a wall it sits in, or off a surface it nearly
// touches; switch it off if it is still inside something.
@compute @workgroup_size(64) fn cs_classify(@builtin(global_invocation_id) id: vec3u) {
  let slot = id.x;
  if (slot >= gi.update.y) {
    return;
  }
  let index = probeOfSlot(slot);
  let perProbe = gi.atlas.w;
  var backfaces = 0u;
  var nearestBack = 1e9;
  var backDir = vec3f(0.0);
  var nearestFront = 1e9;
  var frontDir = vec3f(0.0);
  for (var r = 0u; r < perProbe; r += 1u) {
    let ray = rays[slot * perProbe + r];
    let dir = probeRayDirection(r);
    if (ray.w < 0.0) {
      backfaces += 1u;
      let t = -ray.w * 5.0;
      if (t < nearestBack) {
        nearestBack = t;
        backDir = dir;
      }
    } else if (ray.w < nearestFront) {
      nearestFront = ray.w;
      frontDir = dir;
    }
  }
  let minSpacing = min(gi.spacing.x, min(gi.spacing.y, gi.spacing.z));
  let limit = gi.spacing.xyz * 0.45;
  let inside = f32(backfaces) / f32(perProbe);
  var offset = probeStates[index].xyz;
  if (inside > 0.25) {
    offset += backDir * (nearestBack + 0.5 * minSpacing);
  } else if (nearestFront < 0.2 * minSpacing) {
    offset -= frontDir * (0.2 * minSpacing - nearestFront);
  }
  offset = clamp(offset, -limit, limit);
  probeStates[index] = vec4f(offset, select(2.0, 1.0, inside <= 0.25));
}
`;

module.exports = {
  code,
  IRRADIANCE_INTERIOR,
  DISTANCE_INTERIOR,
  entryPoints: [
    { stage: "compute", name: "cs_trace" },
    { stage: "compute", name: "cs_blend_irradiance" },
    { stage: "compute", name: "cs_blend_distance" },
    { stage: "compute", name: "cs_write_irradiance" },
    { stage: "compute", name: "cs_write_distance" },
    { stage: "compute", name: "cs_classify" },
  ],
  bindings: [
    [0, 0],
    [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8],
    [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7],
  ],
};
