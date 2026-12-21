// Surface response to light: GGX microfacets with height-correlated Smith
// visibility and Schlick Fresnel, a Lambert base, a clearcoat lobe over it
// and Charlie sheen for cloth. Used by the lighting pass and, in a cheaper
// form, by every ray that shades a hit.

const { DUAL_LOBE } = require("../skin");

const BRDF = /* wgsl */ `
struct Surface {
  position: vec3f,
  normal: vec3f,
  view: vec3f,
  diffuse: vec3f,
  f0: vec3f,
  roughness: f32,
  clearcoat: f32,
  clearcoatRoughness: f32,
  sheen: f32,
  sheenColor: vec3f,
  // 1 for skin: two specular lobes (skin.js DUAL_LOBE).
  skin: f32,
}

// A light's reflection, its diffuse and specular parts apart: skin's
// diffuse goes on to be scattered under the surface.
struct Lobes {
  diffuse: vec3f,
  specular: vec3f,
}

fn distributionGGX(noh: f32, a: f32) -> f32 {
  let a2 = a * a;
  let f = (noh * a2 - noh) * noh + 1.0;
  return a2 / (PI * f * f);
}

fn visibilitySmith(nov: f32, nol: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gv = nol * sqrt(nov * nov * (1.0 - a2) + a2);
  let gl = nov * sqrt(nol * nol * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}

fn fresnelSchlick(f0: vec3f, voh: f32) -> vec3f {
  let f = pow(1.0 - voh, 5.0);
  return f0 + (1.0 - f0) * f;
}

fn distributionCharlie(noh: f32, a: f32) -> f32 {
  let inv = 1.0 / a;
  let sin2 = max(1.0 - noh * noh, 0.0078125);
  return (2.0 + inv) * pow(sin2, inv * 0.5) / TAU;
}

// Radiance reflected toward the eye per unit of irradiance arriving from l.
// widen: how much the light's own size softens the highlight (alpha added).
fn shadeSplit(s: Surface, l: vec3f, widen: f32) -> Lobes {
  var lobes: Lobes;
  let nol = dot(s.normal, l);
  if (nol <= 0.0) {
    return lobes;
  }
  let h = normalize(s.view + l);
  let nov = max(dot(s.normal, s.view), 1e-4);
  let noh = max(dot(s.normal, h), 0.0);
  let voh = max(dot(s.view, h), 0.0);
  let f = fresnelSchlick(s.f0, voh);
  var specular: vec3f;
  if (s.skin > 0.5) {
    // Skin's oil and its rougher cells beneath: two lobes, mixed.
    let r0 = s.roughness * ${DUAL_LOBE.near};
    let r1 = s.roughness * ${DUAL_LOBE.far};
    let a0 = clamp(r0 * r0 + widen, 0.002, 1.0);
    let a1 = clamp(r1 * r1 + widen, 0.002, 1.0);
    let near = distributionGGX(noh, a0) * visibilitySmith(nov, nol, a0);
    let far = distributionGGX(noh, a1) * visibilitySmith(nov, nol, a1);
    specular = mix(near, far, ${DUAL_LOBE.mix}) * f;
  } else {
    let a = s.roughness * s.roughness;
    let aw = clamp(a + widen, 0.002, 1.0);
    specular = distributionGGX(noh, aw) * visibilitySmith(nov, nol, aw) * f;
  }
  var diffuse = s.diffuse * INV_PI * (1.0 - f);
  if (s.sheen > 0.0) {
    // The G-buffer keeps no sheen roughness; woven cloth sits near 0.6.
    diffuse += s.sheenColor * s.sheen * distributionCharlie(noh, 0.6) / (4.0 * (nol + nov - nol * nov));
  }
  if (s.clearcoat > 0.0) {
    let ac = clamp(s.clearcoatRoughness * s.clearcoatRoughness + widen, 0.002, 1.0);
    let fc = fresnelSchlick(vec3f(0.04), voh).x * s.clearcoat;
    let coat = distributionGGX(noh, ac) * (0.25 / max(voh * voh, 1e-3)) * fc;
    diffuse *= 1.0 - fc;
    specular = specular * (1.0 - fc) + vec3f(coat);
  }
  lobes.diffuse = diffuse * nol;
  lobes.specular = specular * nol;
  return lobes;
}

fn shade(s: Surface, l: vec3f, widen: f32) -> vec3f {
  let lobes = shadeSplit(s, l, widen);
  return lobes.diffuse + lobes.specular;
}
`;

// The split-sum's second half, the directional albedo of the specular lobe
// (DFG), as Karis's analytic fit: reflected light from an environment of
// radiance L is L x envBrdf(f0, roughness, n.v).
const SPLIT_SUM = /* wgsl */ `
fn envBrdf(f0: vec3f, roughness: f32, nov: f32) -> vec3f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = roughness * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * nov)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
`;

module.exports = { BRDF, SPLIT_SUM };
