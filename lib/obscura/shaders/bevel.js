// Rounded edges and worn paint, for the G-buffer. lib/obscura/bevel.js gives
// each flat face's vertices their distances to up to four of its sharp
// edges (interpolated, exact on a flat face) and each edge's angle over pi.
// Here the normal turns toward an edge within a fillet's width of it, as
// bevel.js's bevelledNormal does, and paint wears through in flecks near
// the edges.
const { FAR } = require("../bevel");

const BEVEL = /* wgsl */ `
const BEVEL_FAR = ${FAR}.0;

// The rounded normal (xyz) and the distance to the nearest rounded edge
// (w, BEVEL_FAR when none). Each distance's gradient in the face's plane
// comes from its screen derivatives by the cotangent frame, as perturb's
// tangents do; the distance falls toward its edge, so the edge lies down
// the gradient. A fillet narrower than the pixel is spread over it and
// turned less.
fn bevelNormal(n: vec3f, world: vec3f, dist: vec4f, bend: vec4f, radius: f32, footprint: f32) -> vec4f {
  let dp1 = dpdx(world);
  let dp2 = dpdy(world);
  let dd1 = dpdx(dist);
  let dd2 = dpdy(dist);
  let dp2perp = cross(dp2, n);
  let dp1perp = cross(n, dp1);
  let det = dot(dp1, dp2perp);
  var normal = n;
  var nearest = BEVEL_FAR;
  for (var k = 0u; k < 4u; k++) {
    let theta = bend[k] * PI;
    if (theta <= 0.0 || dist[k] >= BEVEL_FAR * 0.5) {
      continue;
    }
    nearest = min(nearest, max(dist[k], 0.0));
    let w = radius * tan(theta * 0.5);
    let widened = max(w, footprint);
    if (!(w > 0.0) || dist[k] >= widened || abs(det) < 1e-24) {
      continue;
    }
    let gradient = (dp2perp * dd1[k] + dp1perp * dd2[k]) / det;
    let size = length(gradient);
    if (!(size > 1e-6)) {
      continue;
    }
    let outward = -gradient / size;
    let phi = theta * 0.5 * (1.0 - max(dist[k], 0.0) / widened) * (w / widened);
    let turned = normal * cos(phi) + outward * sin(phi);
    normal = normalize(turned);
  }
  return vec4f(normal, nearest);
}

fn bevelHash(c: vec3i) -> f32 {
  var h = (bitcast<u32>(c.x) * 73856093u) ^ (bitcast<u32>(c.y) * 19349663u) ^ (bitcast<u32>(c.z) * 83492791u);
  h = h ^ (h >> 16u);
  h = h * 0x7feb352du;
  h = h ^ (h >> 15u);
  h = h * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return f32(h) / 4294967295.0;
}

// Value noise on the integer lattice, 0 to 1.
fn wearNoise(p: vec3f) -> f32 {
  let cell = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let x00 = mix(bevelHash(cell), bevelHash(cell + vec3i(1, 0, 0)), u.x);
  let x10 = mix(bevelHash(cell + vec3i(0, 1, 0)), bevelHash(cell + vec3i(1, 1, 0)), u.x);
  let x01 = mix(bevelHash(cell + vec3i(0, 0, 1)), bevelHash(cell + vec3i(1, 0, 1)), u.x);
  let x11 = mix(bevelHash(cell + vec3i(0, 1, 1)), bevelHash(cell + vec3i(1, 1, 1)), u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}

// Paint worn through to the primed steel under it, in flecks, likelier the
// nearer a rounded edge (within about 3 cm) and the more worn the surface.
fn chipped(world: vec3f, edge: f32, wear: f32) -> bool {
  if (wear <= 0.0 || edge > 0.06) {
    return false;
  }
  let along = wearNoise(world * 60.0);
  let exposed = 1.0 - smoothstep(0.0, 0.03, edge + 0.025 * (along - 0.5));
  let fleck = wearNoise(world * 220.0 + vec3f(17.0));
  return exposed * wear > fleck;
}
`;

// Primed steel where the paint has worn through.
const PRIMER = [0.05, 0.045, 0.04];

module.exports = { BEVEL, PRIMER };
