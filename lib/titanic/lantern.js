// A work lamp hung in front of the band. The ship's own lamps are all on
// the deckhouse walls, behind the musicians, so their faces were dark as
// they played. This is an invention of the scene, but one the crew could
// have rigged to see boat 8 away: a cluster of the ship's bulbs under an
// enamelled hood, on a line from the boat's davit to the corner of the
// first-class entrance. It is a light like any other on deck: Obscura
// traces its shadows and bounces, and it dips and fails with the rest.
// Pure, so it is checked in node; lib/titanic/ship.js makes the meshes.
const { LAMP } = require("./photometry");

// The line: made fast to boat 8's davit and to the deckhouse eave, drawn
// down by the lamp `hung` of the way along.
const LINE = { from: [1.01, 3.3, -100.6], to: [5.24, 3.1, -105.64], hung: 0.36, dip: 0.34, sag: 0.03, radius: 0.007 };

const lerp = (a, b, t) => a + (b - a) * t;

// The line at t, 0 to 1: two spans to the lamp, each sagging a little.
function lineAt(t) {
  const span = t < LINE.hung ? t / LINE.hung : (1 - t) / (1 - LINE.hung);
  const y = lerp(LINE.from[1], LINE.to[1], t) - LINE.dip * span - LINE.sag * 4 * span * (1 - span);
  return [lerp(LINE.from[0], LINE.to[0], t), y, lerp(LINE.from[2], LINE.to[2], t)];
}

const HOOK = lineAt(LINE.hung);
const BULBS = 4;
const LANTERN = {
  // The middle of the cluster, level with the hood's rim.
  position: [HOOK[0], HOOK[1] - 0.25, HOOK[2]],
  bulbs: BULBS,
  candela: BULBS * LAMP.candela,
  bulbRadius: 0.03,
  // The cluster's radius: how soft its shadows are.
  radius: 0.075,
};

// A profile of [radius, height] turned about a vertical axis at `centre`.
// Its surface faces left of the way the profile runs seen from outside:
// outward where it climbs, inward where it falls.
function turned(material, centre, profile, segments = 32) {
  const positions = [], normals = [], indices = [];
  const slope = profile.map((_, i) => {
    const [a, b] = [profile[Math.max(0, i - 1)], profile[Math.min(profile.length - 1, i + 1)]];
    const [nr, ny] = [b[1] - a[1], a[0] - b[0]];
    const length = Math.hypot(nr, ny) || 1;
    return [nr / length, ny / length];
  });
  profile.forEach(([r, y], i) => {
    for (let j = 0; j <= segments; j += 1) {
      const angle = (j / segments) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      positions.push(centre[0] + r * cos, centre[1] + y, centre[2] + r * sin);
      normals.push(slope[i][0] * cos, slope[i][1], slope[i][0] * sin);
      if (i === profile.length - 1 || j === segments) continue;
      const a = i * (segments + 1) + j, b = a + segments + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  return { material, positions, normals, indices };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const length = Math.hypot(...a) || 1;
  return a.map((v) => v / length);
};

// A round cord through `path`. `side` is any direction the path never runs.
function cord(material, path, radius, side = [0, 1, 0], segments = 8) {
  const positions = [], normals = [], indices = [];
  path.forEach((point, i) => {
    const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    const along = unit(b.map((v, k) => v - a[k]));
    const u = unit(cross(side, along));
    const v = cross(along, u);
    for (let j = 0; j <= segments; j += 1) {
      const angle = (j / segments) * Math.PI * 2;
      const normal = [0, 1, 2].map((k) => Math.cos(angle) * u[k] + Math.sin(angle) * v[k]);
      positions.push(...point.map((p, k) => p + radius * normal[k]));
      normals.push(...normal);
      if (i === path.length - 1 || j === segments) continue;
      const q = i * (segments + 1) + j, r = q + segments + 1;
      indices.push(q, q + 1, r, q + 1, r + 1, r);
    }
  });
  return { material, positions, normals, indices };
}

const steps = (count, at) => Array.from({ length: count + 1 }, (_, i) => at(i / count));
const below = (point, y) => [point[0], point[1] + y, point[2]];

// A pear-shaped bulb hanging cap up, its glass centred on the origin.
const pear = (r) => steps(12, (t) => {
  const angle = -Math.PI / 2 + t * Math.PI * 0.78;
  return [Math.max(0.0005, r * Math.cos(angle)), r * Math.sin(angle)];
});

// The lantern's parts: { material, positions, normals, indices }, in the
// ship's metres; `material` is a name from the set's palette
// (lib/titanic/photometry.js), or "bulb".
function bandLantern() {
  const centre = LANTERN.position;
  const parts = [
    cord("rope", steps(24, (t) => lineAt(t * LINE.hung)), LINE.radius),
    cord("rope", steps(36, (t) => lineAt(lerp(LINE.hung, 1, t))), LINE.radius),
    // The flex, married to the line back to the deckhouse and slacker.
    cord("black", steps(48, (t) => below(lineAt(lerp(LINE.hung, 1, t)), -0.015 - 0.05 * Math.abs(Math.sin(t * Math.PI * 5)))), 0.004),
    // The hook and the stem under it.
    cord("iron", steps(20, (t) => [HOOK[0] + 0.022 * Math.sin(t * 2 * Math.PI), HOOK[1] - 0.012 + 0.022 * Math.cos(t * 2 * Math.PI), HOOK[2]]), 0.004, [0, 0, 1]),
    turned("iron", centre, [[0.001, 0.128], [0.03, 0.13], [0.03, 0.17], [0.012, 0.185], [0.01, 0.222], [0.0005, 0.224]], 16),
    // The hood, a spun dish: dark outside, white enamel inside.
    turned("iron", centre, [[0.15, 0.004], [0.156, 0.01], [0.148, 0.036], [0.124, 0.078], [0.086, 0.114], [0.042, 0.132], [0.0005, 0.136]], 40),
    turned("china", centre, [[0.0005, 0.128], [0.04, 0.125], [0.083, 0.107], [0.12, 0.073], [0.143, 0.034], [0.15, 0.004]], 40),
  ];
  for (let i = 0; i < BULBS; i += 1) {
    const angle = (i + 0.5) * ((2 * Math.PI) / BULBS);
    const at = [centre[0] + 0.06 * Math.cos(angle), centre[1], centre[2] + 0.06 * Math.sin(angle)];
    parts.push(turned("bulb", at, pear(LANTERN.bulbRadius), 16));
    parts.push(turned("brass", at, [[0.0005, 0.024], [0.0145, 0.026], [0.0145, 0.062], [0.011, 0.07], [0.011, 0.12]], 12));
  }
  return parts;
}

module.exports = { LANTERN, LINE, bandLantern, lineAt };
