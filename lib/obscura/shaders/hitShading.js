// What a traced ray sees where it lands on the scene's fixed triangles: the
// light leaving that point toward the ray's origin. The same answer for a
// probe ray, a reflection ray and a ray off the glass:
//
//   emissive + albedo x ((sun through its shadow map
//                         + one lamp, chosen by its share, behind a shadow ray) / pi
//                        + the bounced light there)
//
// Needs, from the including program: frame, lights (array<Light>), shadowMap
// and shadowSampler; TRACE, LOCAL_LIGHTS and COLOR before it; and
// fn hitIndirect(p, n, v) -> vec3f, the bounced irradiance (lux) at a hit,
// which a probe ray reads from the probes' last answer and a reflection ray
// from the probes once they are ready.

const HIT_SHADING = /* wgsl */ `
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

// Radiance back along a ray that hit (dir, from origin), in nits; chance
// picks the lamp. Back faces of single-sided triangles are dark: the inside
// of something.
fn shadeHit(hit: Hit, origin: vec3f, dir: vec3f, chance: f32) -> vec3f {
  if (!hit.front && !triangleDoubleSided(hit.triangle)) {
    return vec3f(0.0);
  }
  let p = origin + dir * hit.t;
  var n = triangleNormal(hit.triangle);
  if (dot(n, dir) > 0.0) {
    n = -n;
  }
  let albedo = triangleAlbedo(hit.triangle);
  let direct = sunIrradianceAt(p, n) + lampIrradianceAt(p, n, chance);
  return triangleEmissive(hit.triangle) + albedo * (direct / PI + hitIndirect(p, n, -dir));
}
`;

module.exports = { HIT_SHADING };
