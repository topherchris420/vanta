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
// from the probes once they are ready; and one of FLAT_HITS or TEXTURED_HITS,
// which say what colour the surface is there.
//
// `cone` is how fast the ray's footprint widens, in metres per metre: a
// mirror's ray reads the surface's picture sharply, a rough one its blur.

// Every triangle its mean colour: all a probe can resolve.
const FLAT_HITS = /* wgsl */ `
struct HitSurface {
  albedo: vec3f,
  emissive: vec3f,
}
fn surfaceAt(hit: Hit, p: vec3f, width: f32) -> HitSurface {
  return HitSurface(triangleAlbedo(hit.triangle), triangleEmissive(hit.triangle));
}
`;

// The surface's own picture, from the texture array (layers.js), at the mip
// the ray's footprint covers. Needs triangleSurfaces, surfaceLayers and
// surfaceSampler.
const TEXTURED_HITS = /* wgsl */ `
struct HitSurface {
  albedo: vec3f,
  emissive: vec3f,
}
fn surfaceAt(hit: Hit, p: vec3f, width: f32) -> HitSurface {
  let t = hit.triangle;
  var out = HitSurface(triangleAlbedo(t), triangleEmissive(t));
  let s = triangleSurfaces[t];
  let layer = s.w >> 24u;
  if (layer == 255u) {
    return out;
  }
  let a = triangleVertex(t, 0u);
  let e1 = triangleVertex(t, 1u) - a;
  let e2 = triangleVertex(t, 2u) - a;
  let q = p - a;
  let d11 = dot(e1, e1);
  let d12 = dot(e1, e2);
  let d22 = dot(e2, e2);
  let q1 = dot(q, e1);
  let q2 = dot(q, e2);
  let det = d11 * d22 - d12 * d12;
  if (det < 1e-20) {
    return out;
  }
  let v = (d22 * q1 - d12 * q2) / det;
  let w = (d11 * q2 - d12 * q1) / det;
  let uv0 = unpack2x16float(s.x);
  let duv1 = unpack2x16float(s.y) - uv0;
  let duv2 = unpack2x16float(s.z) - uv0;
  let uv = uv0 + duv1 * v + duv2 * w;
  // Texels to a metre here, from the triangle's area on the picture and in
  // the room.
  let density = sqrt(abs(duv1.x * duv2.y - duv1.y * duv2.x) / sqrt(det));
  let size = f32(textureDimensions(surfaceLayers).x);
  let level = log2(max(width * density * size, 1.0));
  let picture = textureSampleLevel(surfaceLayers, surfaceSampler, uv, layer, level).rgb;
  if (((triangleRecords[t].x >> 25u) & 1u) == 1u) {
    let mean = textureSampleLevel(surfaceLayers, surfaceSampler, vec2f(0.5), layer, 16.0).rgb;
    out.emissive *= picture / max(mean, vec3f(0.004));
  } else {
    let root = vec3f(f32(s.w & 255u), f32((s.w >> 8u) & 255u), f32((s.w >> 16u) & 255u)) / 255.0;
    out.albedo = picture * root * root;
  }
  return out;
}
`;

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
fn shadeHit(hit: Hit, origin: vec3f, dir: vec3f, chance: f32, cone: f32) -> vec3f {
  if (!hit.front && !triangleDoubleSided(hit.triangle)) {
    return vec3f(0.0);
  }
  let p = origin + dir * hit.t;
  var n = triangleNormal(hit.triangle);
  if (dot(n, dir) > 0.0) {
    n = -n;
  }
  let surface = surfaceAt(hit, p, cone * hit.t);
  let direct = sunIrradianceAt(p, n) + lampIrradianceAt(p, n, chance);
  return surface.emissive + surface.albedo * (direct / PI + hitIndirect(p, n, -dir));
}
`;

module.exports = { FLAT_HITS, HIT_SHADING, TEXTURED_HITS };
