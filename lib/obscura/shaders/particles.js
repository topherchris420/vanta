// Lit particles: motes of dust or puffs of steam that show where light
// passes through the air. Each is a camera-facing disc lit by the sun
// through its shadow map and by the lamps: its radiance is the illuminance
// x the mote's albedo x a forward-scattering phase, so motes sparkle in a
// shaft and vanish in shade. A lamp's light falls off with the square of
// distance inside its range, as it does in the haze, and casts no shadow
// on a mote. A mote smaller than a pixel and a half is drawn that size and
// dimmed by the ratio of areas, so its light does not depend on the
// resolution. Drawn additively into the lit picture, depth-tested against
// the G-buffer.
//
// particles: two vec4s each, (x, y, z, radius in metres) and (albedo rgb,
// opacity).
const { CONSTANTS, FRAME_STRUCT, frameBinding } = require("./common");
const { LIGHT_STRUCT } = require("./lightTypes");
const { PHASE, SUN_VISIBILITY } = require("./volumetrics");

// Forward scattering of a mote, larger than a wavelength.
const ANISOTROPY = 0.55;

const code = /* wgsl */ `
${FRAME_STRUCT}
${CONSTANTS}
${LIGHT_STRUCT}
${frameBinding(0, 0)}
@group(1) @binding(0) var<storage, read> particles: array<vec4f>;
@group(1) @binding(1) var shadowMap: texture_depth_2d;
@group(1) @binding(2) var shadowSampler: sampler_comparison;
@group(1) @binding(3) var<storage, read> lights: array<Light>;
${PHASE}
${SUN_VISIBILITY}

const ANISOTROPY = ${ANISOTROPY};

// Every lamp's light scattered toward the eye by a mote at p; forward is
// the direction from the eye to the mote.
fn lampLight(p: vec3f, forward: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < frame.counts.x; i++) {
    let light = lights[i];
    let toLight = light.position.xyz - p;
    let d2 = max(dot(toLight, toLight), 0.01);
    let range = light.position.w;
    var window = 1.0;
    if (range > 0.0) {
      let r = clamp(1.0 - pow(sqrt(d2) / range, 4.0), 0.0, 1.0);
      window = r * r;
    }
    sum += light.color.rgb * window / d2 * henyeyGreenstein(dot(toLight / sqrt(d2), forward), ANISOTROPY);
  }
  return sum;
}

struct MoteOut {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) radiance: vec3f,
}

@vertex fn vs_particle(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> MoteOut {
  let corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let corner = corners[vertex];
  let body = particles[instance * 2u];
  let look = particles[instance * 2u + 1u];
  let centre = body.xyz;
  let toEye = frame.cameraPos.xyz - centre;
  let distance = max(length(toEye), 1e-3);
  let forward = -toEye / distance;
  let right = normalize(cross(forward, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(forward.y) > 0.99)));
  let up = cross(right, forward);
  let size = max(body.w, distance * frame.extra.y * 0.75);
  let dimming = (body.w / size) * (body.w / size);
  let lit = frame.sunRadiance.rgb * sunVisibility(centre) * henyeyGreenstein(dot(frame.sunDir.xyz, forward), ANISOTROPY) + lampLight(centre, forward);
  var out: MoteOut;
  out.position = frame.viewProj * vec4f(centre + (right * corner.x + up * corner.y) * size, 1.0);
  out.corner = corner;
  out.radiance = lit * look.rgb * look.a * dimming * frame.time.w;
  return out;
}

@fragment fn fs_particle(in: MoteOut) -> @location(0) vec4f {
  // A soft disc carrying the light of a hard one of the same radius: a
  // gaussian exp(-3 r^2) integrates to pi / 3 over the plane.
  let falloff = exp(-dot(in.corner, in.corner) * 3.0) * 3.0;
  return vec4f(min(in.radiance * falloff, vec3f(60000.0)), 0.0);
}
`;

module.exports = {
  code,
  ANISOTROPY,
  entryPoints: [
    { stage: "vertex", name: "vs_particle" },
    { stage: "fragment", name: "fs_particle" },
  ],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3]],
};
