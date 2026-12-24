// The five bells as turned work: every part is a closed outline spun about the
// bell's axis. Measurements are millimetres down from the ring the cord ties
// to, and out from the axis. They follow the silhouettes of the atelier lamp
// study (public/chimes), so the page keeps its five shapes.
//
// An outline is a list of points { r, y, nr, ny } with y pointing up, in
// metres, each with the outward normal of the true curve. Nothing downstream
// has to guess a normal from facets.

const MM = 0.001;
// Glass is blown to four millimetres. Its pleats are gentle: what matters is
// how far they tip the surface, because a steep pleat catches every light in
// the room and a shallow one keeps a window's reflection in one place.
const WALL = 4;
const PLEAT = 0.3;
const FLUTE = 0.85;
// The body of the longest bell, and the widest, with room to march in.
const DOMAIN = { radius: 0.136, top: 0.006, bottom: -0.404 };

const BRASS = 0;
const LACQUER = 1;

const point = (r, down, nr, nd) => {
  const length = Math.hypot(nr, nd) || 1;
  return { r: r * MM, y: -down * MM, nr: nr / length, ny: -nd / length };
};

// A solid ring (or a ball, when it sits on the axis).
const ring = (radius, down, thick, steps = 28) => {
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    return point(radius + thick * Math.cos(angle), down + thick * Math.sin(angle), Math.cos(angle), Math.sin(angle));
  });
  return points;
};

// A disc with a rolled edge.
const disc = (radius, top, bottom, steps = 12) => {
  const half = (bottom - top) / 2;
  const middle = top + half;
  const points = [point(0, top, 0, -1), point(radius - half, top, 0, -1)];
  for (let i = 1; i < steps; i += 1) {
    const angle = -Math.PI / 2 + (i / steps) * Math.PI;
    points.push(point(radius - half + half * Math.cos(angle), middle + half * Math.sin(angle), Math.cos(angle), Math.sin(angle)));
  }
  points.push(point(radius - half, bottom, 0, 1), point(0, bottom, 0, 1));
  return points;
};

const ball = (radius, down, steps = 40) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = -Math.PI / 2 + (i / steps) * Math.PI;
  return point(radius * Math.cos(angle), down + radius * Math.sin(angle), Math.cos(angle), Math.sin(angle));
});

// A smooth curve through a few turned points (Catmull-Rom), as [r, down, nr, nd].
const curve = (knots, steps = 14) => {
  const at = (i) => knots[Math.min(knots.length - 1, Math.max(0, i))];
  const samples = [];
  for (let i = 0; i < knots.length - 1; i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const last = i === knots.length - 2;
    for (let j = 0; j < steps + (last ? 1 : 0); j += 1) {
      const t = j / steps;
      const mix = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      const slope = (k) => 0.5 * ((c[k] - a[k]) + 2 * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t + 3 * (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t);
      // Going down the outside, outward is the tangent turned a quarter.
      const [dr, dd] = [slope(0), slope(1)];
      const length = Math.hypot(dr, dd) || 1;
      samples.push([mix(0), mix(1), dd / length, -dr / length]);
    }
  }
  return samples;
};

const straight = (from, to, steps = 10) => {
  const [dr, dd] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dr, dd);
  return Array.from({ length: steps + 1 }, (_, i) => [
    from[0] + (dr * i) / steps, from[1] + (dd * i) / steps, dd / length, -dr / length,
  ]);
};

// Part of an ellipse centred on the axis, from one height to another.
const oval = (across, tall, middle, from, to, steps = 48) => Array.from({ length: steps + 1 }, (_, i) => {
  const down = from + ((to - from) * i) / steps;
  const sine = (down - middle) / tall;
  const r = across * Math.sqrt(Math.max(0, 1 - sine * sine));
  const [nr, nd] = [r / (across * across), (down - middle) / (tall * tall)];
  const length = Math.hypot(nr, nd) || 1;
  return [r, down, nr / length, nd / length];
});

// Blow a wall inward from an outside line and close it at both ends.
const blown = (outside) => [
  ...outside.map(([r, down, nr, nd]) => point(r, down, nr, nd)),
  ...[...outside].reverse().map(([r, down, nr, nd]) => point(Math.max(1, r - WALL * nr), down - WALL * nd, -nr, -nd)),
];

const turned = (outside) => {
  const [first, last] = [outside[0], outside[outside.length - 1]];
  return [
    point(0, first[1], 0, -1), point(first[0], first[1], 0, -1),
    ...outside.map(([r, down, nr, nd]) => point(r, down, nr, nd)),
    point(last[0], last[1], 0, 1), point(0, last[1], 0, 1),
  ];
};

const brass = (points) => ({ points, material: BRASS });
const lacquer = (points) => ({ points, material: LACQUER });

// Every bell hangs from the same stem, ball, saucer and lacquered cap.
const HEAD = [
  brass(ring(5.6, 5.5, 3.6, 24)),
  lacquer(disc(6.4, 7, 28)),
  brass(ring(6.4, 29.5, 3)),
  brass(ring(6.4, 35.8, 3)),
  brass(ball(22.8, 59)),
  brass(disc(38, 70.5, 79)),
  lacquer(disc(54, 78, 88.5)),
];

// A brass ball closes the bottom; the tongue hangs from its middle.
const foot = (down) => brass(ball(26.5, down));

const BELLS = {
  writing: {
    pleats: 10,
    glass: [...straight([50, 86], [63, 98]).slice(0, -1), ...curve([[63, 98], [67.6, 106], [68, 116]], 8).slice(0, -1),
      ...straight([68, 116], [68, 334], 20).slice(0, -1), ...curve([[68, 334], [67, 344], [62, 354], [48, 369]], 8)],
    metal: [brass(ring(66, 104, 3.9)), brass(ring(66.2, 120, 3.9)), brass(ring(68, 227, 2)), brass(ring(66.4, 331, 3.9)),
      brass(ring(65.6, 348, 4.2)), brass(disc(47, 364.5, 371))],
    bands: [104, 120, 227, 331, 348],
    foot: 371,
    tongue: 427,
    size: [146, 452],
  },
  instruments: {
    pleats: 8,
    glass: oval(118.5, 118.5, 200, 94, 301),
    metal: [brass(disc(68, 87.5, 98.5)), brass(ring(116.5, 184, 4)), brass(ring(117.6, 197, 4)), brass(ring(117.2, 210, 4)),
      brass(ring(64, 299.5, 4.4)), brass(disc(65, 296.5, 302.5)), brass(disc(46.5, 303.5, 312))],
    bands: [184, 197, 210],
    foot: 313,
    tongue: 369,
    size: [252, 394],
  },
  worlds: {
    pleats: 8,
    glass: [...curve([[52, 86], [88, 93], [113, 100.5], [119.5, 109]], 9).slice(0, -1), ...straight([119.5, 109], [98, 277], 20)],
    metal: [brass(ring(119, 106, 4)), brass(ring(117.6, 122, 4)), brass(ring(114, 148, 3.6)), brass(ring(98.2, 273, 3.8)),
      brass(disc(99, 276, 283)),
      { ...brass(ring(92, 290.5, 7.4)), fluted: true },
      { ...brass(turned(curve([[95, 294], [77, 311], [54, 325], [39.5, 337], [33, 350], [28.5, 366]], 9))), fluted: true },
      brass(ring(25.4, 364.5, 3.2))],
    bands: [106, 122, 148, 273],
    flutes: [286, 361],
    foot: 372,
    tongue: 429.5,
    size: [254, 454],
  },
  art: {
    pleats: 5,
    glass: [...straight([52, 86], [104, 99]).slice(0, -1), ...curve([[104, 99], [111, 103.5], [112, 112]], 8).slice(0, -1),
      ...straight([112, 112], [112, 140], 8).slice(0, -1), ...curve([[112, 140], [110.4, 150], [106, 161]], 8).slice(0, -1),
      ...straight([106, 161], [47.6, 298], 20)],
    metal: [brass(ring(110, 104, 3.9)), brass(ring(112.6, 141.5, 4.2)), brass(ring(109, 155.5, 3.9)), brass(ring(47, 296, 4)),
      brass(disc(46.5, 303, 312)), brass(disc(43, 297, 305))],
    bands: [104, 141.5, 155.5],
    foot: 313,
    tongue: 369,
    size: [242, 394],
  },
  music: {
    pleats: 12,
    glass: oval(100, 153.6, 222, 94, 355),
    metal: [brass(disc(60, 87.5, 98.5)), brass(ring(70.4, 115, 3.9)), brass(ring(99.8, 226, 2.4)), brass(ring(70.6, 329, 3.9)),
      brass(ring(54, 350.5, 4.4)), brass(disc(56, 347.5, 354)), brass(disc(46.5, 356, 364.5))],
    bands: [115, 226, 329],
    foot: 366,
    tongue: 426,
    size: [210, 449],
  },
};

// The fittings are spun and cast hollow, so a little under half of each is
// brass. The tongue's drop is solid.
const DENSITY = { glass: 2500, metal: 8500 * 0.45, drop: 8500 };
const TONGUE = { across: 15 * MM, tall: 21.5 * MM, rod: 1.7 * MM };

// Volume, middle and inertia of a spun outline, by Green's theorem over its
// edges (Simpson on each, exact for the cubics that come up).
const spin = (points) => {
  let volume = 0;
  let first = 0;
  let about = 0;
  let along = 0;
  points.forEach((from, i) => {
    const to = points[(i + 1) % points.length];
    const step = to.y - from.y;
    [[0, 1 / 6], [0.5, 4 / 6], [1, 1 / 6]].forEach(([t, weight]) => {
      const r = from.r + (to.r - from.r) * t;
      const y = from.y + step * t;
      volume += Math.PI * r * r * step * weight;
      first += Math.PI * r * r * y * step * weight;
      about += (Math.PI / 4) * r ** 4 * step * weight + Math.PI * r * r * y * y * step * weight;
      along += (Math.PI / 2) * r ** 4 * step * weight;
    });
  });
  const sign = Math.sign(volume) || 1;
  return { volume: volume * sign, first: first * sign, about: about * sign, along: along * sign };
};

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

// How deep the pleats run at a height, for the slope they are meant to have.
// The bands gather them flat.
const pleatDepth = (bell, pleats, down) => {
  const line = bell.glass;
  const [top, bottom] = [line[0][1], line[line.length - 1][1]];
  const i = Math.max(1, line.findIndex(([, at]) => at >= down));
  const [from, to] = [line[i - 1], line[i]];
  const r = from[0] + (to[0] - from[0]) * Math.min(1, Math.max(0, (down - from[1]) / (to[1] - from[1] || 1)));
  const ends = Math.min(smooth((down - top) / 14), smooth((bottom - down) / 14));
  return ((PLEAT * r) / pleats) * bell.bands.reduce((depth, at) => depth * (0.18 + 0.82 * smooth((Math.abs(down - at) - 3) / 9)), ends);
};
// The brass cup under the middle bell is gadrooned from its rim to its waist.
const fluteDepth = (bell, pleats, down) => {
  if (!bell.flutes) return 0;
  const [top, bottom] = bell.flutes;
  const t = Math.min(1, Math.max(0, (down - top) / (bottom - top)));
  return ((FLUTE * (98 - 68 * smooth(t))) / pleats) * Math.min(smooth((down - top + 5) / 6), smooth((bottom - down) / 14));
};

// Everything the renderer and the physics need to know about one bell.
// `harmonic` is the note's place in the chord: the pleats are a whole number
// of times that, and it is how many ways the glass bends when it rings.
const createBell = (id, harmonic) => {
  const shape = BELLS[id];
  if (!shape) throw new Error(`No bell is drawn for "${id}".`);
  const glass = blown(shape.glass);
  const metal = [...HEAD, ...shape.metal, foot(shape.foot)];
  const parts = [
    { ...spin(glass), density: DENSITY.glass },
    ...metal.map(({ points }) => ({ ...spin(points), density: DENSITY.metal })),
  ];
  const total = (key) => parts.reduce((sum, part) => sum + part[key] * part.density, 0);
  const mass = total("volume");
  const middle = -total("first") / mass;
  const tongueVolume = (4 / 3) * Math.PI * TONGUE.across ** 2 * TONGUE.tall;
  const inside = shape.glass.map(([r, down, nr, nd]) => ({ r: (r - WALL * nr) * MM, y: -(down - WALL * nd) * MM, nr: -nr, ny: nd }));
  return {
    id,
    harmonic,
    pleats: shape.pleats * harmonic,
    glass: { points: glass },
    metal,
    inside,
    bulb: -((shape.glass[0][1] + shape.glass[shape.glass.length - 1][1]) / 2) * MM,
    foot: -shape.foot * MM,
    floor: -(shape.foot + 26.5) * MM,
    widest: Math.max(...glass.map(({ r }) => r), ...metal.flatMap(({ points }) => points.map(({ r }) => r))),
    size: shape.size,
    pleatAt: (y) => pleatDepth(shape, shape.pleats * harmonic, -y / MM) * MM,
    fluteAt: (y) => fluteDepth(shape, shape.pleats * harmonic, -y / MM) * MM,
    body: {
      mass,
      // Distance below the cord to the centre of mass, and the inertia across
      // and about the axis, both taken at that centre.
      middle,
      across: total("about") - mass * middle * middle,
      along: total("along"),
    },
    tongue: {
      ...TONGUE,
      hinge: shape.foot * MM,
      reach: (shape.tongue - shape.foot) * MM,
      mass: tongueVolume * DENSITY.drop,
      across: (tongueVolume * DENSITY.drop * (TONGUE.across ** 2 + TONGUE.tall ** 2)) / 5,
    },
  };
};

// The outermost surface at each of a number of heights: where the light cache
// keeps its patches on the outside of a bell.
const outsideRows = (bell, rows) => {
  const outlines = [bell.glass.points, ...bell.metal.map(({ points }) => points)];
  return Array.from({ length: rows }, (_, row) => {
    const y = bell.floor * ((row + 0.5) / rows);
    let best = { r: 0.002, y, nr: 1, ny: 0 };
    outlines.forEach((points) => points.forEach((from, i) => {
      const to = points[(i + 1) % points.length];
      if ((from.y - y) * (to.y - y) > 0 || from.y === to.y) return;
      const t = (y - from.y) / (to.y - from.y);
      const r = from.r + (to.r - from.r) * t;
      if (r <= best.r) return;
      const [nr, ny] = [from.nr + (to.nr - from.nr) * t, from.ny + (to.ny - from.ny) * t];
      const length = Math.hypot(nr, ny) || 1;
      best = { r, y, nr: nr / length, ny: ny / length };
    }));
    return best;
  });
};

// Patches on the inside of the glass, even in height between its two ends.
const insideRows = (bell, rows) => {
  const wall = bell.inside;
  const [top, bottom] = [wall[0].y, wall[wall.length - 1].y];
  return Array.from({ length: rows }, (_, row) => {
    const y = top + (bottom - top) * ((row + 0.5) / rows);
    const i = Math.max(0, wall.findIndex((at, k) => k < wall.length - 1 && at.y >= y && wall[k + 1].y <= y));
    const [from, to] = [wall[i], wall[i + 1]];
    const t = (y - from.y) / (to.y - from.y || 1);
    const [nr, ny] = [from.nr + (to.nr - from.nr) * t, from.ny + (to.ny - from.ny) * t];
    const length = Math.hypot(nr, ny) || 1;
    return { r: from.r + (to.r - from.r) * t, y, nr: nr / length, ny: ny / length };
  });
};

module.exports = { BRASS, DOMAIN, LACQUER, WALL: WALL * MM, createBell, insideRows, outsideRows, spin };
