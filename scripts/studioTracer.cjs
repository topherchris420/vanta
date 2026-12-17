// Triangle queries for the studio light bake. exportStudioLight.cjs already
// puts every opaque triangle in world space, in eight floats per vertex.
const BINS = 12;
const MAX_DEPTH = 48;
const MIN_DISTANCE = 0.0005; // half a millimetre

function empty(boxes, offset) {
  for (let k = 0; k < 3; k++) {
    boxes[offset + k] = Infinity;
    boxes[offset + k + 3] = -Infinity;
  }
}

function extend(boxes, offset, other, index) {
  for (let k = 0; k < 3; k++) {
    boxes[offset + k] = Math.min(boxes[offset + k], other[index + k]);
    boxes[offset + k + 3] = Math.max(boxes[offset + k + 3], other[index + k + 3]);
  }
}

// Half the surface area. Only ratios of areas enter the split cost.
function area(boxes, i) {
  return (boxes[i + 3] - boxes[i]) * (boxes[i + 4] - boxes[i + 1]) +
    (boxes[i + 5] - boxes[i + 2]) * (boxes[i + 3] - boxes[i] + boxes[i + 4] - boxes[i + 1]);
}

function buildHierarchy(vertices, count) {
  const order = new Uint32Array(count);
  const bounds = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    order[i] = i;
    for (let k = 0; k < 3; k++) {
      const a = vertices[i * 24 + k], b = vertices[i * 24 + k + 8], c = vertices[i * 24 + k + 16];
      bounds[6 * i + k] = Math.min(a, b, c);
      bounds[6 * i + k + 3] = Math.max(a, b, c);
    }
  }
  // Consecutive child pairs. Six bounds followed by (first triangle, count)
  // or (left child, -split axis). Offsets are in floats throughout the tree.
  const nodes = new Float32Array(Math.max(1, 2 * count) * 8);
  let next = 8;
  const bins = new Float64Array(BINS * 6);
  const counts = new Uint32Array(BINS);
  const costs = new Float64Array(BINS);
  const sum = new Float64Array(6);
  const center = (i, axis) => (bounds[6 * order[i] + axis] + bounds[6 * order[i] + axis + 3]) * 0.5;

  function split(node, start, end, depth) {
    empty(nodes, node);
    for (let i = start; i < end; i++) extend(nodes, node, bounds, order[i] * 6);
    nodes[node + 6] = start;
    nodes[node + 7] = end - start;
    if (end - start <= 4 || depth === MAX_DEPTH) return;

    // Bucket by box centre and try all bucket boundaries on all three
    // axes. A large wall among many tiny fittings needs a different split
    // from a stack of identical books. Keep a leaf if no split pays off.
    let cost = area(nodes, node) * (end - start - 1);
    let best = -1, plane = 0;
    for (let axis = 0; axis < 3; axis++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = start; i < end; i++) {
        const c = center(i, axis);
        lo = Math.min(lo, c);
        hi = Math.max(hi, c);
      }
      if (hi <= lo) continue;
      const scale = BINS / (hi - lo);
      counts.fill(0);
      for (let b = 0; b < BINS; b++) empty(bins, 6 * b);
      for (let i = start; i < end; i++) {
        const b = Math.min(BINS - 1, Math.floor((center(i, axis) - lo) * scale));
        counts[b]++;
        extend(bins, 6 * b, bounds, 6 * order[i]);
      }
      empty(sum, 0);
      let n = 0;
      for (let b = BINS - 1; b > 0; b--) {
        extend(sum, 0, bins, 6 * b);
        n += counts[b];
        costs[b] = n * area(sum, 0);
      }
      empty(sum, 0);
      n = 0;
      for (let b = 0; b < BINS - 1; b++) {
        extend(sum, 0, bins, 6 * b);
        n += counts[b];
        const trial = n * area(sum, 0) + costs[b + 1];
        if (trial < cost) {
          best = axis;
          plane = lo + (b + 1) / scale;
          cost = trial;
        }
      }
    }
    if (best < 0) return;
    let mid = start;
    for (let i = start; i < end; i++) {
      if (center(i, best) >= plane) continue;
      const first = order[mid];
      order[mid++] = order[i];
      order[i] = first;
    }
    if (mid === start || mid === end) return;
    const left = next;
    next += 16;
    nodes[node + 6] = left;
    nodes[node + 7] = -best;
    split(left, start, mid, depth + 1);
    split(left + 8, mid, end, depth + 1);
  }
  split(0, 0, count, 0);
  return { order, nodes };
}

function buildTracer(scene, vertices) {
  const count = vertices.length / 24;
  const materials = new Uint32Array(count);
  let cursor = 0;
  for (const mesh of scene.meshes) {
    if (mesh.vertices % 3) throw new Error("Incomplete studio triangle");
    materials.fill(mesh.material, cursor, cursor + mesh.vertices / 3);
    cursor += mesh.vertices / 3;
  }
  if (cursor !== count) throw new Error("Studio mesh metadata and vertex count differ");
  const { order, nodes } = buildHierarchy(vertices, count);
  // Leaf-local data: origin, the two edges and material. Keep edges in
  // double precision so that neighbouring triangles share the same seam.
  const triangles = new Float64Array(10 * count);
  for (let i = 0; i < count; i++) {
    const p = 24 * order[i];
    for (let k = 0; k < 3; k++) {
      triangles[10 * i + k] = vertices[p + k];
      triangles[10 * i + 3 + k] = vertices[p + 8 + k] - vertices[p + k];
      triangles[10 * i + 6 + k] = vertices[p + 16 + k] - vertices[p + k];
    }
    triangles[10 * i + 9] = materials[order[i]];
  }
  const stack = new Uint32Array(MAX_DEPTH + 1);
  const hit = { distance: 0, nx: 0, ny: 0, nz: 0, material: 0 };

  // Direction is unit length. The next trace reuses the same hit record.
  function trace(ox, oy, oz, dx, dy, dz, maxDistance = Infinity) {
    if (!count) return null;
    // Finite reciprocals for parallel rays lying exactly on a box face.
    const ix = dx === 0 ? 1e30 : 1 / dx;
    const iy = dy === 0 ? 1e30 : 1 / dy;
    const iz = dz === 0 ? 1e30 : 1 / dz;
    const x = dx < 0 ? 3 : 0, y = dy < 0 ? 4 : 1, z = dz < 0 ? 5 : 2;
    let distance = maxDistance, closest = -1, side = 1;
    let top = 1;
    stack[0] = 0;
    while (top) {
      const i = stack[--top];
      const near = Math.max(MIN_DISTANCE, (nodes[i + x] - ox) * ix,
        (nodes[i + y] - oy) * iy, (nodes[i + z] - oz) * iz);
      const far = Math.min(distance, (nodes[i + 3 - x] - ox) * ix,
        (nodes[i + 5 - y] - oy) * iy, (nodes[i + 7 - z] - oz) * iz);
      if (near > far) continue;
      const first = nodes[i + 6], length = nodes[i + 7];
      if (length <= 0) {
        // Visit the nearer half first so its hit can prune the other half.
        const reverse = (length === 0 ? dx : length === -1 ? dy : dz) < 0;
        stack[top++] = reverse ? first : first + 8;
        stack[top++] = reverse ? first + 8 : first;
        continue;
      }
      // Two-sided Möller–Trumbore. The determinant sign orients the normal.
      for (let j = 10 * first; j < 10 * (first + length); j += 10) {
        const ax = triangles[j + 3], ay = triangles[j + 4], az = triangles[j + 5];
        const bx = triangles[j + 6], by = triangles[j + 7], bz = triangles[j + 8];
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx;
        const det = ax * px + ay * py + az * pz;
        if (Math.abs(det) < 1e-14) continue;
        const tx = ox - triangles[j], ty = oy - triangles[j + 1], tz = oz - triangles[j + 2];
        const inv = 1 / det;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < -1e-10 || u > 1 + 1e-10) continue;
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-10 || u + v > 1 + 1e-10) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t < MIN_DISTANCE || t >= distance) continue;
        distance = t;
        closest = j;
        side = det > 0 ? 1 : -1;
      }
    }
    if (closest < 0) return null;
    const ax = triangles[closest + 3], ay = triangles[closest + 4], az = triangles[closest + 5];
    const bx = triangles[closest + 6], by = triangles[closest + 7], bz = triangles[closest + 8];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const factor = side / Math.sqrt(nx * nx + ny * ny + nz * nz);
    hit.distance = distance;
    hit.nx = factor * nx;
    hit.ny = factor * ny;
    hit.nz = factor * nz;
    hit.material = triangles[closest + 9];
    return hit;
  }
  return { trace };
}

module.exports = { buildTracer };
