// A bounding volume hierarchy over triangles, so a ray can find what it hits
// without testing every triangle. Built on the CPU with the surface area
// heuristic (binned), flattened depth first into 32-byte nodes the GPU walks:
//
//   f32 min.x, min.y, min.z, u32 a     interior: a = index of the right child
//   f32 max.x, max.y, max.z, u32 count leaf: a = first entry of `order`, count > 0
//
// An interior node's left child is the node after it. `order` lists triangle
// indices so that every leaf's triangles are contiguous. The traversal here is
// the reference the WGSL in shaders/trace.js mirrors, and is what node tests
// check against brute force.

const NODE_WORDS = 8;
// Costs of one box test and one triangle test, relative to each other.
const TRAVERSAL_COST = 1;
const INTERSECT_COST = 1;

const surfaceArea = (b, o) => {
  const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2];
  return x < 0 ? 0 : 2 * (x * y + y * z + z * x);
};

// Build in steps so a large scene can yield to the page: iterate the
// generator, or call buildBvh for the finished tree.
function* buildBvhSteps(positions, { leafSize = 4, bins = 16, split = "sah", stepBudget = 20000 } = {}) {
  const count = Math.floor(positions.length / 9);
  const triBounds = new Float32Array(count * 6);
  const centroids = new Float32Array(count * 3);
  for (let t = 0; t < count; t += 1) {
    const p = t * 9;
    for (let axis = 0; axis < 3; axis += 1) {
      const a = positions[p + axis], b = positions[p + 3 + axis], c = positions[p + 6 + axis];
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
      triBounds[t * 6 + axis] = lo;
      triBounds[t * 6 + 3 + axis] = hi;
      centroids[t * 3 + axis] = (lo + hi) * 0.5;
    }
  }
  const order = new Uint32Array(count);
  for (let t = 0; t < count; t += 1) order[t] = t;

  const maxNodes = Math.max(1, 2 * count - 1);
  const buffer = new ArrayBuffer(maxNodes * NODE_WORDS * 4);
  const floats = new Float32Array(buffer);
  const words = new Uint32Array(buffer);
  let nodeCount = 0;
  let work = 0;

  const binBounds = new Float32Array(bins * 6);
  const binCounts = new Uint32Array(bins);
  const rightArea = new Float64Array(bins);
  const rightCount = new Uint32Array(bins);
  const scratch = new Float32Array(6);

  const reset = (b, o) => {
    b[o] = b[o + 1] = b[o + 2] = Infinity;
    b[o + 3] = b[o + 4] = b[o + 5] = -Infinity;
  };
  const grow = (b, o, source, s) => {
    for (let axis = 0; axis < 3; axis += 1) {
      if (source[s + axis] < b[o + axis]) b[o + axis] = source[s + axis];
      if (source[s + 3 + axis] > b[o + 3 + axis]) b[o + 3 + axis] = source[s + 3 + axis];
    }
  };

  // Partition order[start, end) so entries with goesLeft come first.
  const partition = (start, end, goesLeft) => {
    let i = start, j = end - 1;
    while (i <= j) {
      if (goesLeft(order[i])) i += 1;
      else {
        const swap = order[i];
        order[i] = order[j];
        order[j] = swap;
        j -= 1;
      }
    }
    return i;
  };

  const medianSplit = (start, end, axis) => {
    const slice = Array.from(order.subarray(start, end));
    slice.sort((a, b) => centroids[a * 3 + axis] - centroids[b * 3 + axis] || a - b);
    order.set(slice, start);
    return start + (slice.length >> 1);
  };

  function* buildNode(start, end) {
    const node = nodeCount;
    nodeCount += 1;
    const o = node * NODE_WORDS;
    // The node's bounds, and its centroids' bounds for choosing the split.
    reset(scratch, 0);
    let cminX = Infinity, cminY = Infinity, cminZ = Infinity, cmaxX = -Infinity, cmaxY = -Infinity, cmaxZ = -Infinity;
    for (let i = start; i < end; i += 1) {
      const t = order[i];
      grow(scratch, 0, triBounds, t * 6);
      const cx = centroids[t * 3], cy = centroids[t * 3 + 1], cz = centroids[t * 3 + 2];
      if (cx < cminX) cminX = cx; if (cx > cmaxX) cmaxX = cx;
      if (cy < cminY) cminY = cy; if (cy > cmaxY) cmaxY = cy;
      if (cz < cminZ) cminZ = cz; if (cz > cmaxZ) cmaxZ = cz;
    }
    floats[o] = scratch[0]; floats[o + 1] = scratch[1]; floats[o + 2] = scratch[2];
    floats[o + 4] = scratch[3]; floats[o + 5] = scratch[4]; floats[o + 6] = scratch[5];

    const n = end - start;
    work += n;
    if (work > stepBudget) {
      work = 0;
      yield;
    }
    const makeLeaf = () => {
      words[o + 3] = start;
      words[o + 7] = n;
    };
    if (n <= leafSize) return makeLeaf();

    const extents = [cmaxX - cminX, cmaxY - cminY, cmaxZ - cminZ];
    const mins = [cminX, cminY, cminZ];
    const axis = extents[0] >= extents[1] && extents[0] >= extents[2] ? 0 : extents[1] >= extents[2] ? 1 : 2;
    let mid;
    if (extents[axis] <= 0) {
      // Every centroid at one point: no plane separates them, so halve the list.
      mid = start + (n >> 1);
    } else if (split === "median") {
      mid = medianSplit(start, end, axis);
    } else {
      // Bin the centroids along the widest axis and sweep for the cheapest plane.
      const scale = bins / extents[axis];
      const min = mins[axis];
      const binOf = (t) => Math.min(bins - 1, Math.floor((centroids[t * 3 + axis] - min) * scale));
      binCounts.fill(0);
      for (let b = 0; b < bins; b += 1) reset(binBounds, b * 6);
      for (let i = start; i < end; i += 1) {
        const t = order[i];
        const b = binOf(t);
        binCounts[b] += 1;
        grow(binBounds, b * 6, triBounds, t * 6);
      }
      reset(scratch, 0);
      let running = 0;
      for (let b = bins - 1; b > 0; b -= 1) {
        if (binCounts[b]) grow(scratch, 0, binBounds, b * 6);
        running += binCounts[b];
        rightArea[b] = surfaceArea(scratch, 0);
        rightCount[b] = running;
      }
      reset(scratch, 0);
      running = 0;
      let bestCost = Infinity, bestBin = -1;
      for (let b = 1; b < bins; b += 1) {
        if (binCounts[b - 1]) grow(scratch, 0, binBounds, (b - 1) * 6);
        running += binCounts[b - 1];
        if (!running || !rightCount[b]) continue;
        const cost = surfaceArea(scratch, 0) * running + rightArea[b] * rightCount[b];
        if (cost < bestCost) {
          bestCost = cost;
          bestBin = b;
        }
      }
      if (bestBin < 0) mid = medianSplit(start, end, axis);
      else mid = partition(start, end, (t) => binOf(t) < bestBin);
      if (mid === start || mid === end) mid = medianSplit(start, end, axis);
    }
    words[o + 7] = 0;
    yield* buildNode(start, mid);
    words[o + 3] = nodeCount;
    yield* buildNode(mid, end);
  }

  if (count) yield* buildNode(0, count);
  else {
    // An empty scene: one leaf that holds nothing and that no ray can enter.
    floats.set([Infinity, Infinity, Infinity], 0);
    floats.set([-Infinity, -Infinity, -Infinity], 4);
    nodeCount = 1;
  }
  return { nodes: buffer.slice(0, nodeCount * NODE_WORDS * 4), order, nodeCount };
}

const buildBvh = (positions, options) => {
  const steps = buildBvhSteps(positions, options);
  for (;;) {
    const { value, done } = steps.next();
    if (done) return value;
  }
};

// Möller–Trumbore. `front` when the ray meets the counter-clockwise side.
const intersectTriangle = (positions, t, origin, dir, tMax) => {
  const p = t * 9;
  const e1x = positions[p + 3] - positions[p], e1y = positions[p + 4] - positions[p + 1], e1z = positions[p + 5] - positions[p + 2];
  const e2x = positions[p + 6] - positions[p], e2y = positions[p + 7] - positions[p + 1], e2z = positions[p + 8] - positions[p + 2];
  const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const sx = origin[0] - positions[p], sy = origin[1] - positions[p + 1], sz = origin[2] - positions[p + 2];
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < 0 || u > 1) return null;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv;
  if (v < 0 || u + v > 1) return null;
  const distance = (e2x * qx + e2y * qy + e2z * qz) * inv;
  if (distance <= 1e-7 || distance >= tMax) return null;
  return { t: distance, triangle: t, u, v, front: det > 0 };
};

const intersectBrute = (positions, origin, dir, tMax) => {
  let best = null;
  const count = Math.floor(positions.length / 9);
  for (let t = 0; t < count; t += 1) {
    const hit = intersectTriangle(positions, t, origin, dir, best ? best.t : tMax);
    if (hit) best = hit;
  }
  return best;
};

// Slab test: the entry distance, or Infinity on a miss.
const enterBox = (floats, o, origin, inv, tMax) => {
  let lo = 0, hi = tMax;
  for (let axis = 0; axis < 3; axis += 1) {
    let a = (floats[o + axis] - origin[axis]) * inv[axis];
    let b = (floats[o + 4 + axis] - origin[axis]) * inv[axis];
    if (a > b) { const swap = a; a = b; b = swap; }
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return Infinity;
  }
  return lo;
};

const intersectBvh = (bvh, positions, origin, dir, tMax) => {
  const floats = new Float32Array(bvh.nodes);
  const words = new Uint32Array(bvh.nodes);
  const inv = dir.map((d) => 1 / d);
  const stack = [0];
  let best = null;
  let limit = tMax;
  while (stack.length) {
    const node = stack.pop();
    const o = node * NODE_WORDS;
    if (enterBox(floats, o, origin, inv, limit) === Infinity) continue;
    const count = words[o + 7];
    if (count) {
      const first = words[o + 3];
      for (let i = first; i < first + count; i += 1) {
        const hit = intersectTriangle(positions, bvh.order[i], origin, dir, limit);
        if (hit) {
          best = hit;
          limit = hit.t;
        }
      }
      continue;
    }
    // Visit the nearer child first: push it last.
    const left = node + 1, right = words[o + 3];
    const dl = enterBox(floats, left * NODE_WORDS, origin, inv, limit);
    const dr = enterBox(floats, right * NODE_WORDS, origin, inv, limit);
    if (dl <= dr) {
      if (dr !== Infinity) stack.push(right);
      if (dl !== Infinity) stack.push(left);
    } else {
      if (dl !== Infinity) stack.push(left);
      stack.push(right);
    }
  }
  return best;
};

// The expected cost of a random ray through the tree, relative to the root.
const sahCost = (bvh) => {
  const floats = new Float32Array(bvh.nodes);
  const words = new Uint32Array(bvh.nodes);
  const root = surfaceArea([floats[0], floats[1], floats[2], floats[4], floats[5], floats[6]], 0) || 1;
  let cost = 0;
  for (let n = 0; n < bvh.nodeCount; n += 1) {
    const o = n * NODE_WORDS;
    const area = surfaceArea([floats[o], floats[o + 1], floats[o + 2], floats[o + 4], floats[o + 5], floats[o + 6]], 0) / root;
    const count = words[o + 7];
    cost += count ? area * count * INTERSECT_COST : area * TRAVERSAL_COST;
  }
  return cost;
};

module.exports = { NODE_WORDS, buildBvh, buildBvhSteps, intersectBvh, intersectBrute, sahCost };
