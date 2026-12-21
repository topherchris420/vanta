// Rounded edges without new triangles. A real edge is never a mathematical
// line: painted steel is rolled, a teak caprail is planed round, and the
// round catches the light as a bright line. The set is built of boxes, so
// each flat face here learns its distance to up to four of its sharp
// convex edges, and each edge's angle. The distance to a line is affine
// across a flat face, so interpolated per vertex it is exact everywhere on
// the face; the G-buffer (shaders/bevel.js) turns the normal toward an edge
// within a fillet's width of it.
//
// An edge is bevelled when both its faces are flat-shaded (its ends are not
// shared by index: shared vertices mean the mesh is already smooth there),
// it is convex, and the faces meet at 20° to 150°. A vertex two faces both
// need is split, since each face has its own distances.
// Pure, so it is checked in node.

// The distance of a slot no edge uses, in metres.
const FAR = 1000;
const DEGREE = Math.PI / 180;
const DEFAULTS = { minAngle: 20 * DEGREE, maxAngle: 150 * DEGREE, slots: 4 };
// Triangles flatter than this (m²) have no normal worth trusting.
const MIN_AREA = 1e-10;
// Positions within a tenth of a millimetre are one point.
const WELD = 1e4;
// Two triangles are one face when their normals agree within a degree.
const COPLANAR = Math.cos(1 * DEGREE);
// A face lies inside a side's line when no vertex is further out than this.
const INSIDE = 1e-5;

function find(parent, i) {
  while (parent[i] !== i) {
    parent[i] = parent[parent[i]];
    i = parent[i];
  }
  return i;
}

function bevelEdges({ position, normal, index }, options = {}) {
  const { minAngle, maxAngle, slots } = { ...DEFAULTS, ...options };
  const vertexCount = position.length / 3;
  const indices = index ?? Uint32Array.from({ length: vertexCount }, (_, i) => i);
  const triangles = Math.floor(indices.length / 3);

  // Each triangle's unit normal, or zero for a degenerate one.
  const faceNormal = new Float64Array(triangles * 3);
  const valid = new Uint8Array(triangles);
  for (let t = 0; t < triangles; t += 1) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (!(length / 2 > MIN_AREA)) continue;
    valid[t] = 1;
    faceNormal[t * 3] = nx / length; faceNormal[t * 3 + 1] = ny / length; faceNormal[t * 3 + 2] = nz / length;
  }
  const agree = (s, t) => faceNormal[s * 3] * faceNormal[t * 3] + faceNormal[s * 3 + 1] * faceNormal[t * 3 + 1] + faceNormal[s * 3 + 2] * faceNormal[t * 3 + 2];

  // Edges by index, and by welded position.
  const welded = new Uint32Array(vertexCount);
  const weldIds = new Map();
  for (let v = 0; v < vertexCount; v += 1) {
    const key = `${Math.round(position[v * 3] * WELD)},${Math.round(position[v * 3 + 1] * WELD)},${Math.round(position[v * 3 + 2] * WELD)}`;
    let id = weldIds.get(key);
    if (id === undefined) {
      id = weldIds.size;
      weldIds.set(key, id);
    }
    welded[v] = id;
  }
  const pairKey = (a, b, n) => (a < b ? a * n + b : b * n + a);
  const byIndex = new Map();
  const byWeld = new Map();
  const weldCount = weldIds.size;
  for (let t = 0; t < triangles; t += 1) {
    if (!valid[t]) continue;
    for (let e = 0; e < 3; e += 1) {
      const a = indices[t * 3 + e], b = indices[t * 3 + ((e + 1) % 3)];
      const ik = pairKey(a, b, vertexCount);
      const list = byIndex.get(ik);
      if (list) list.push(t);
      else byIndex.set(ik, [t]);
      const wk = pairKey(welded[a], welded[b], weldCount);
      const wl = byWeld.get(wk);
      if (wl) wl.push(t);
      else byWeld.set(wk, [t]);
    }
  }

  // Faces: triangles joined across shared index edges when coplanar.
  const parent = Uint32Array.from({ length: triangles }, (_, i) => i);
  for (const list of byIndex.values()) {
    for (let i = 1; i < list.length; i += 1) {
      if (agree(list[0], list[i]) >= COPLANAR) {
        const ra = find(parent, list[0]), rb = find(parent, list[i]);
        if (ra !== rb) parent[rb] = ra;
      }
    }
  }
  const faces = new Map();
  for (let t = 0; t < triangles; t += 1) {
    if (!valid[t]) continue;
    const root = find(parent, t);
    const face = faces.get(root);
    if (face) face.push(t);
    else faces.set(root, [t]);
  }

  // Each face's sides: its convex, flat-shaded, sharp boundary edges.
  const faceOf = new Int32Array(triangles).fill(-1);
  for (const [root, list] of faces) for (const t of list) faceOf[t] = root;
  const sidesOf = new Map();
  for (const [root, list] of faces) {
    const n = [faceNormal[root * 3], faceNormal[root * 3 + 1], faceNormal[root * 3 + 2]];
    const uses = new Map();
    for (const t of list) {
      for (let e = 0; e < 3; e += 1) {
        const a = indices[t * 3 + e], b = indices[t * 3 + ((e + 1) % 3)];
        const k = pairKey(a, b, vertexCount);
        const use = uses.get(k);
        if (use) use.count += 1;
        else uses.set(k, { a, b, t, count: 1 });
      }
    }
    const lines = [];
    for (const [k, { a, b, count }] of uses) {
      if (count !== 1) continue;
      // Shared by index with another face: smooth there already.
      if (byIndex.get(k).some((t) => faceOf[t] !== root)) continue;
      const across = byWeld.get(pairKey(welded[a], welded[b], weldCount)).filter((t) => faceOf[t] !== root);
      if (across.length !== 1) continue;
      const other = across[0];
      const cosine = Math.max(-1, Math.min(1, agree(root, other)));
      const theta = Math.acos(cosine);
      if (theta < minAngle || theta > maxAngle) continue;
      // Convex: the neighbour's far corner lies behind this face's plane.
      let far = -1;
      for (let e = 0; e < 3; e += 1) {
        const v = indices[other * 3 + e];
        if (welded[v] !== welded[a] && welded[v] !== welded[b]) far = v;
      }
      if (far < 0) continue;
      const behind = (position[far * 3] - position[a * 3]) * n[0] + (position[far * 3 + 1] - position[a * 3 + 1]) * n[1] + (position[far * 3 + 2] - position[a * 3 + 2]) * n[2];
      if (!(behind < -1e-6)) continue;
      const ax = position[a * 3], ay = position[a * 3 + 1], az = position[a * 3 + 2];
      const ex = position[b * 3] - ax, ey = position[b * 3 + 1] - ay, ez = position[b * 3 + 2] - az;
      const length = Math.hypot(ex, ey, ez);
      if (!(length > 0)) continue;
      const dx = ex / length, dy = ey / length, dz = ez / length;
      // In the face's plane, square to the edge.
      let ix = n[1] * dz - n[2] * dy, iy = n[2] * dx - n[0] * dz, iz = n[0] * dy - n[1] * dx;
      // Collinear pieces of one side are one line.
      const offset = ix * ax + iy * ay + iz * az;
      const same = lines.find((line) => Math.abs(Math.abs(line.dir[0] * dx + line.dir[1] * dy + line.dir[2] * dz) - 1) < 1e-6
        && Math.abs(line.inward[0] * ax + line.inward[1] * ay + line.inward[2] * az - line.offset) < 1e-5);
      if (same) {
        same.length += length;
        continue;
      }
      lines.push({ point: [ax, ay, az], dir: [dx, dy, dz], inward: [ix, iy, iz], offset, length, theta });
    }
    if (lines.length === 0) continue;
    // The face's own vertices.
    const vertices = [...new Set(list.flatMap((t) => [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]]))];
    const kept = [];
    for (const line of lines) {
      // Point the normal of the line into the face.
      let sum = 0;
      for (const v of vertices) sum += (position[v * 3] - line.point[0]) * line.inward[0] + (position[v * 3 + 1] - line.point[1]) * line.inward[1] + (position[v * 3 + 2] - line.point[2]) * line.inward[2];
      if (sum < 0) line.inward = line.inward.map((x) => -x);
      const outside = vertices.some((v) => (position[v * 3] - line.point[0]) * line.inward[0] + (position[v * 3 + 1] - line.point[1]) * line.inward[1] + (position[v * 3 + 2] - line.point[2]) * line.inward[2] < -INSIDE);
      if (!outside) kept.push(line);
    }
    kept.sort((p, q) => q.length - p.length);
    let chosen = kept;
    if (kept.length > slots) {
      // Too many sides (a round cap): keep only those clearly longer than
      // the rest, so a round edge is never rounded on some sides only.
      const cut = kept[slots].length * 2;
      chosen = kept.slice(0, slots).filter((line) => line.length > cut);
    }
    if (chosen.length) sidesOf.set(root, { vertices, lines: chosen });
  }

  // Vertices: the first face to use a vertex keeps it; any other face that
  // uses it, when either has sides, gets its own copy.
  const remap = Array.from({ length: vertexCount }, (_, i) => i);
  const owner = new Int32Array(vertexCount).fill(-1);
  const newIndex = Uint32Array.from(indices);
  const copies = new Map();
  for (const [root, list] of faces) {
    for (const t of list) {
      for (let e = 0; e < 3; e += 1) {
        const v = indices[t * 3 + e];
        if (owner[v] === -1) owner[v] = root;
        if (owner[v] === root) continue;
        if (!sidesOf.has(root) && !sidesOf.has(owner[v])) continue;
        const key = `${v}:${root}`;
        let copy = copies.get(key);
        if (copy === undefined) {
          copy = remap.length;
          remap.push(v);
          copies.set(key, copy);
        }
        newIndex[t * 3 + e] = copy;
      }
    }
  }
  const total = remap.length;
  const distance = new Float32Array(total * slots).fill(FAR);
  const bend = new Float32Array(total * slots);
  const write = (vertex, sides) => {
    const v = remap[vertex];
    sides.lines.forEach((line, slot) => {
      distance[vertex * slots + slot] = (position[v * 3] - line.point[0]) * line.inward[0] + (position[v * 3 + 1] - line.point[1]) * line.inward[1] + (position[v * 3 + 2] - line.point[2]) * line.inward[2];
      bend[vertex * slots + slot] = line.theta;
    });
  };
  for (const [root, sides] of sidesOf) {
    const seen = new Set();
    for (const t of faces.get(root)) {
      for (let e = 0; e < 3; e += 1) {
        const vertex = newIndex[t * 3 + e];
        if (seen.has(vertex)) continue;
        seen.add(vertex);
        write(vertex, sides);
      }
    }
  }
  return { remap: Uint32Array.from(remap), index: newIndex, distance, bend };
}

// IEEE half-precision bits of a number, rounded to nearest: the vertex
// stream carries the distances as float16x4.
const scratch = new Float32Array(1);
const scratchBits = new Uint32Array(scratch.buffer);
function halfFloat(x) {
  scratch[0] = x;
  const bits = scratchBits[0];
  const sign = (bits >>> 16) & 0x8000;
  const exponent = (bits >>> 23) & 0xff;
  const mantissa = bits & 0x7fffff;
  if (exponent === 0xff) return sign | 0x7c00 | (mantissa ? 0x200 : 0);
  const e = exponent - 127 + 15;
  if (e >= 31) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    const m = (mantissa | 0x800000) >>> (1 - e);
    return sign | ((m + 0x1000) >>> 13);
  }
  const half = sign | (e << 10) | (mantissa >>> 13);
  return mantissa & 0x1000 ? half + 1 : half;
}

// The normal across a fillet of `radius` between faces at `theta`, at `d`
// from the edge: turned from `n` toward `outward` (in the face's plane,
// away from the face) by half the angle at the edge, none at the fillet's
// width. A fillet narrower than the pixel's `footprint` is spread over it
// and turned less, so far edges keep their light without flickering. The
// reference for shaders/bevel.js.
function bevelledNormal(n, outward, d, theta, radius, footprint) {
  const w = radius * Math.tan(theta / 2);
  const widened = Math.max(w, footprint);
  if (!(widened > 0) || d >= widened) return [...n];
  const phi = (theta / 2) * (1 - d / widened) * (w / widened);
  const v = n.map((x, i) => x * Math.cos(phi) + outward[i] * Math.sin(phi));
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
}

const component = (attribute, i, c) => (c === 0 ? attribute.getX(i) : c === 1 ? attribute.getY(i) : c === 2 ? attribute.getZ(i) : attribute.getW(i));

function readAll(attribute) {
  const size = attribute.itemSize;
  const out = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i += 1) for (let c = 0; c < size; c += 1) out[i * size + c] = component(attribute, i, c);
  return out;
}

// A three.js geometry given its rounded edges, in place: every attribute
// follows the split vertices, and `bevel` and `bend` (four per vertex) are
// added. `Attribute` is three's BufferAttribute, passed in so this file
// needs neither of three's builds.
function bevelGeometry(geometry, Attribute) {
  const { position, normal } = geometry.attributes;
  const index = geometry.index ? Uint32Array.from(geometry.index.array) : null;
  const { remap, index: split, distance, bend } = bevelEdges({ position: readAll(position), normal: readAll(normal), index });
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const size = attribute.itemSize;
    const out = new Float32Array(remap.length * size);
    for (let v = 0; v < remap.length; v += 1) for (let c = 0; c < size; c += 1) out[v * size + c] = component(attribute, remap[v], c);
    geometry.setAttribute(name, new Attribute(out, size));
  }
  geometry.setAttribute("bevel", new Attribute(distance, 4));
  geometry.setAttribute("bend", new Attribute(bend, 4));
  geometry.setIndex(new Attribute(split, 1));
  return geometry;
}

module.exports = { FAR, bevelEdges, bevelGeometry, bevelledNormal, halfFloat };
