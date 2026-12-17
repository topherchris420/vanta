// Rays through the scene's fixed triangles, on the GPU. Mirrors the
// reference traversal in lib/obscura/bvh.js: 32-byte nodes, an interior
// node's left child right after it and its right child at `a`, a leaf's
// triangles contiguous from `a` (the triangle arrays are already in the
// tree's order, see triangles.js). Records: albedo sRGB8 + flags, emissive
// nits. Rays also meet capsules, which stand in for the avatar (moving, so
// not in the tree): a.xyz radius, b.xyz 0.
//
// Needs, bound by the including program:
//   bvhNodes: array<BvhNode>, trianglePositions: array<f32>,
//   triangleRecords: array<vec4u>, capsules: array<vec4f>, and
//   capsuleCount() -> u32.

const TRACE = /* wgsl */ `
struct BvhNode {
  lo: vec3f,
  a: u32,
  hi: vec3f,
  count: u32,
}

struct Hit {
  t: f32,
  triangle: u32,
  front: bool,
  found: bool,
}

const TRACE_STACK = 48u;
const NO_HIT = 3.0e38;

fn triangleVertex(t: u32, k: u32) -> vec3f {
  let o = t * 9u + k * 3u;
  return vec3f(trianglePositions[o], trianglePositions[o + 1u], trianglePositions[o + 2u]);
}

// The face normal, counter-clockwise side out.
fn triangleNormal(t: u32) -> vec3f {
  let a = triangleVertex(t, 0u);
  return normalize(cross(triangleVertex(t, 1u) - a, triangleVertex(t, 2u) - a));
}

fn triangleAlbedo(t: u32) -> vec3f {
  let word = triangleRecords[t].x;
  let srgb = vec3f(f32(word & 255u), f32((word >> 8u) & 255u), f32((word >> 16u) & 255u)) / 255.0;
  return srgbToLinear(srgb);
}

fn triangleDoubleSided(t: u32) -> bool {
  return ((triangleRecords[t].x >> 24u) & 1u) == 1u;
}

fn triangleEmissive(t: u32) -> vec3f {
  return bitcast<vec3f>(triangleRecords[t].yzw);
}

// Möller-Trumbore; the distance, or NO_HIT. Sets *front for a hit.
fn intersectTriangle(t: u32, origin: vec3f, dir: vec3f, tMax: f32, front: ptr<function, bool>) -> f32 {
  let p0 = triangleVertex(t, 0u);
  let e1 = triangleVertex(t, 1u) - p0;
  let e2 = triangleVertex(t, 2u) - p0;
  let p = cross(dir, e2);
  let det = dot(e1, p);
  if (abs(det) < 1e-12) {
    return NO_HIT;
  }
  let inv = 1.0 / det;
  let s = origin - p0;
  let u = dot(s, p) * inv;
  if (u < 0.0 || u > 1.0) {
    return NO_HIT;
  }
  let q = cross(s, e1);
  let v = dot(dir, q) * inv;
  if (v < 0.0 || u + v > 1.0) {
    return NO_HIT;
  }
  let distance = dot(e2, q) * inv;
  if (distance <= 1e-5 || distance >= tMax) {
    return NO_HIT;
  }
  *front = det > 0.0;
  return distance;
}

// Slab test: the entry distance, or NO_HIT.
fn enterBox(node: BvhNode, origin: vec3f, inv: vec3f, tMax: f32) -> f32 {
  let a = (node.lo - origin) * inv;
  let b = (node.hi - origin) * inv;
  let near = min(a, b);
  let far = max(a, b);
  let lo = max(max(near.x, near.y), max(near.z, 0.0));
  let hi = min(min(far.x, far.y), min(far.z, tMax));
  return select(NO_HIT, lo, lo <= hi);
}

fn safeInverse(dir: vec3f) -> vec3f {
  let tiny = vec3f(1e-20);
  let d = select(dir, select(-tiny, tiny, dir >= vec3f(0.0)), abs(dir) < tiny);
  return 1.0 / d;
}

// The nearest surface along the ray, closer than tMax. With anyHit, the
// first found (for shadow rays), skipping glowing surfaces: a bulb or a
// lamp's diffuser does not shadow its own light.
fn traverse(origin: vec3f, dir: vec3f, tMax: f32, anyHit: bool) -> Hit {
  var hit: Hit;
  hit.t = tMax;
  hit.found = false;
  let inv = safeInverse(dir);
  var stack: array<u32, TRACE_STACK>;
  var sp = 1u;
  stack[0] = 0u;
  loop {
    if (sp == 0u) {
      break;
    }
    sp -= 1u;
    let index = stack[sp];
    let node = bvhNodes[index];
    if (enterBox(node, origin, inv, hit.t) == NO_HIT) {
      continue;
    }
    if (node.count > 0u) {
      for (var i = node.a; i < node.a + node.count; i += 1u) {
        if (anyHit && any(triangleEmissive(i) > vec3f(0.0))) {
          continue;
        }
        var front = false;
        let t = intersectTriangle(i, origin, dir, hit.t, &front);
        if (t != NO_HIT) {
          hit.t = t;
          hit.triangle = i;
          hit.front = front;
          hit.found = true;
          if (anyHit) {
            return hit;
          }
        }
      }
      continue;
    }
    let left = index + 1u;
    let right = node.a;
    let dl = enterBox(bvhNodes[left], origin, inv, hit.t);
    let dr = enterBox(bvhNodes[right], origin, inv, hit.t);
    // Visit the nearer child first: push it last.
    if (sp + 2u > TRACE_STACK) {
      continue;
    }
    if (dl <= dr) {
      if (dr != NO_HIT) { stack[sp] = right; sp += 1u; }
      if (dl != NO_HIT) { stack[sp] = left; sp += 1u; }
    } else {
      if (dl != NO_HIT) { stack[sp] = left; sp += 1u; }
      stack[sp] = right;
      sp += 1u;
    }
  }
  return hit;
}

fn traceRay(origin: vec3f, dir: vec3f, tMax: f32) -> Hit {
  return traverse(origin, dir, tMax, false);
}

// The first distance at which the ray enters a capsule, or NO_HIT. A
// capsule the ray starts inside is ignored (a point on the body itself).
fn capsuleDistance(origin: vec3f, dir: vec3f, tMax: f32) -> f32 {
  var best = NO_HIT;
  let count = capsuleCount();
  for (var i = 0u; i < count; i += 1u) {
    let a = capsules[i * 2u];
    let b = capsules[i * 2u + 1u].xyz;
    let r = a.w;
    // Iñigo Quilez's capsule intersection.
    let ba = b - a.xyz;
    let oa = origin - a.xyz;
    let baba = dot(ba, ba);
    let along = clamp(dot(oa, ba) / max(baba, 1e-8), 0.0, 1.0);
    if (length(oa - ba * along) < r) {
      continue;
    }
    let bard = dot(ba, dir);
    let baoa = dot(ba, oa);
    let rdoa = dot(dir, oa);
    let oaoa = dot(oa, oa);
    var qa = baba - bard * bard;
    var qb = baba * rdoa - baoa * bard;
    var qc = baba * oaoa - baoa * baoa - r * r * baba;
    var h = qb * qb - qa * qc;
    var t = NO_HIT;
    if (h >= 0.0) {
      let side = (-qb - sqrt(h)) / qa;
      let y = baoa + side * bard;
      if (y > 0.0 && y < baba && side > 0.0) {
        t = side;
      } else {
        let oc = select(origin - b, oa, y <= 0.0);
        qb = dot(dir, oc);
        qc = dot(oc, oc) - r * r;
        h = qb * qb - qc;
        if (h > 0.0) {
          let cap = -qb - sqrt(h);
          if (cap > 0.0) {
            t = cap;
          }
        }
      }
    }
    if (t < tMax) {
      best = min(best, t);
    }
  }
  return best;
}

// Whether anything (a fixed surface or a capsule) is on the ray before tMax.
fn shadowRay(origin: vec3f, dir: vec3f, tMax: f32) -> bool {
  if (capsuleDistance(origin, dir, tMax) != NO_HIT) {
    return true;
  }
  return traverse(origin, dir, tMax, true).found;
}
`;

module.exports = { TRACE };
