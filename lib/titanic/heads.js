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

module.exports = { HEADS, cutBelow, fitHead, headTriangles };
