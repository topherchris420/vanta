// Surface response to light: GGX microfacets with height-correlated Smith
// visibility and Schlick Fresnel, a Lambert base, a clearcoat lobe over it
// and Charlie sheen for cloth. Used by the lighting pass and, in a cheaper
// form, by every ray that shades a hit.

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
fn shade(s: Surface, l: vec3f, widen: f32) -> vec3f {
  let nol = dot(s.normal, l);
  if (nol <= 0.0) {
    return vec3f(0.0);
  }
  let h = normalize(s.view + l);
  let nov = max(dot(s.normal, s.view), 1e-4);
  let noh = max(dot(s.normal, h), 0.0);
  let voh = max(dot(s.view, h), 0.0);
  let a = s.roughness * s.roughness;
  let aw = clamp(a + widen, 0.002, 1.0);
  let f = fresnelSchlick(s.f0, voh);
  var specular = distributionGGX(noh, aw) * visibilitySmith(nov, nol, aw) * f;
  var diffuse = s.diffuse * INV_PI * (1.0 - f);
  if (s.sheen > 0.0) {
    // The G-buffer keeps no sheen roughness; woven cloth sits near 0.6.
    diffuse += s.sheenColor * s.sheen * distributionCharlie(noh, 0.6) / (4.0 * (nol + nov - nol * nov));
  }
  var base = diffuse + specular;
  if (s.clearcoat > 0.0) {
    let ac = clamp(s.clearcoatRoughness * s.clearcoatRoughness + widen, 0.002, 1.0);
    let fc = fresnelSchlick(vec3f(0.04), voh).x * s.clearcoat;
    let coat = distributionGGX(noh, ac) * (0.25 / max(voh * voh, 1e-3)) * fc;
    base = base * (1.0 - fc) + vec3f(coat);
  }
  return base * nol;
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
