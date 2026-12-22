// Heads for the band, made from the user's four original faces: each face
// outpainted to a whole head, lifted to a textured mesh, then fitted to a
// musician's rig and trimmed at the neck by scripts/trimHead.js. The game
// drops the rig's own low-poly head and hangs the new one on the head bone.

const HEADS = {
  violin_scarf: { url: "/titanic/cast/heads/violin_scarf.glb" },
  violin_lead: { url: "/titanic/cast/heads/violin_lead.glb" },
  bass: { url: "/titanic/cast/heads/bass.glb" },
};

// The index without the triangles whose three vertices are each weighted
// mostly to one of `headJoints`. A triangle that reaches the neck or the
// collar keeps the body closed.
function headTriangles(index, joints, weights, headJoints) {
  if (!headJoints.length) return index.slice();
  const onHead = (v) => {
    let best = 0;
    for (let k = 1; k < 4; k += 1) if (weights[v * 4 + k] > weights[v * 4 + best]) best = k;
    return headJoints.includes(joints[v * 4 + best]);
  };
  const kept = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    if (!(onHead(a) && onHead(b) && onHead(c))) kept.push(a, b, c);
  }
  return new index.constructor(kept);
}

// The index each part of a body is left with when its head comes off: a
// dressed body is several skinned meshes (cloth, face, hands, instrument).
function beheaded(parts, headJoints) {
  return new Map(parts.map(({ geometry }, i) => [parts[i], headTriangles(geometry.index.array, geometry.attributes.skinIndex.array, geometry.attributes.skinWeight.array, headJoints)]));
}

// The heads were cut for an open collar, stand straight up on their necks
// and carry a little of the shoulders. A person's neck slants: the band's
// collars are 5 cm further back than the head joint. So under the chin the
// neck leans back into the collar, and what stands further out than a neck
// is drawn in to one, and down, so its hem stays inside when the head bends.
// (Cutting the shoulders out instead left holes in the throat.) Positions
// are in the head bone's space; returns new arrays.
const NECK = {
  // From the top of the throat to where it is wholly inside the collar.
  top: 0.03,
  inside: -0.015,
  z: 0.006,
  back: 0.048,
  radius: 0.054,
  taper: 0.15,
  stretch: 1.6,
  // The chin stands further forward than any throat, and stays.
  chin: [-0.075, -0.055],
};
const ramp = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function collared(positions, normals) {
  const neck = { positions: positions.slice(), normals: normals.slice() };
  for (let v = 0; v < positions.length; v += 3) {
    const [x, y, z] = [positions[v], positions[v + 1], positions[v + 2]];
    if (y >= NECK.top) continue;
    const under = ramp(NECK.top, NECK.inside, y);
    const lean = NECK.back * under * (y < 0 ? 1 : ramp(...NECK.chin, z));
    neck.positions[v + 2] = z + lean;
    if (y >= 0) continue;
    const deep = Math.max(0, NECK.inside - y) * NECK.stretch;
    if (deep) neck.positions[v + 1] = NECK.inside - deep;
    const [centre, most] = [NECK.z + NECK.back * under, NECK.radius - deep * NECK.taper];
    const dz = z + lean - centre;
    const out = Math.hypot(x, dz);
    if (out <= most) continue;
    neck.positions[v] = (x / out) * most;
    neck.positions[v + 2] = centre + (dz / out) * most;
    neck.normals.set([x / out, 0, dz / out], v);
  }
  return neck;
}

// Scale and offset that put a head's eyes on the rig's eyes and its chin
// at the rig's chin height. Points map as p·scale + offset.
function fitHead(target, source) {
  const scale = (target.eyes[1] - target.chin) / (source.eyes[1] - source.chin);
  const offset = target.eyes.map((v, i) => v - source.eyes[i] * scale);
  return { scale, offset };
}

// The triangles wholly above height y, re-indexed onto the vertices they
// use; `vertices` lists which old vertex each new one is.
function cutBelow(positions, index, y) {
  const remap = new Map();
  const vertices = [];
  const kept = [];
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]];
    if (tri.some((v) => positions[v * 3 + 1] < y)) continue;
    for (const v of tri) {
      if (!remap.has(v)) {
        remap.set(v, vertices.length);
        vertices.push(v);
      }
      kept.push(remap.get(v));
    }
  }
  return { index: Uint32Array.from(kept), vertices: Uint32Array.from(vertices) };
}

// The cornea: a clear cap over each painted eye, so the lamps catch in it.
// An adult's is 11.5 mm across, curved to an 8 mm radius; it stands about
// 2.4 mm proud of the eye beneath. The heads' eyes are painted on a surface
// that already bulges, so the cap's rim sits a millimetre inside it.
const CORNEA = {
  radius: 0.008,
  diameter: 0.0115,
  inset: 0.001,
  // Wet and clear: what shows is the iris beneath and the lamps' reflection.
  opacity: 0.04,
  roughness: 0.03,
};

// Caps for the eyes (head-space points on the face's surface, from the
// head's extras), each facing out of the face: the rig faces -Z. Returns
// the sphere each cap is cut from (centre, radius) and the half-angle it
// spans about its normal.
function corneas(eyes) {
  const { radius, diameter, inset } = CORNEA;
  const aperture = Math.asin(diameter / 2 / radius);
  const sagitta = radius - radius * Math.cos(aperture);
  const normal = [0, 0, -1];
  return eyes.map((eye) => {
    const apex = eye.map((c, k) => c + normal[k] * (sagitta - inset));
    return { centre: apex.map((c, k) => c - normal[k] * radius), normal, radius, aperture };
  });
}

module.exports = { CORNEA, HEADS, beheaded, collared, corneas, cutBelow, fitHead, headTriangles };
