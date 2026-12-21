// The lamps as every pass reads them: position and range, colour (candela)
// and source radius, spot direction and cone, decay and kind.

const LIGHT_STRUCT = /* wgsl */ `
struct Light {
  position: vec4f,
  color: vec4f,
  direction: vec4f,
  params: vec4f,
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

// The same, its diffuse and specular light apart.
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

module.exports = { LIGHT_STRUCT, LOCAL_LIGHTS };
