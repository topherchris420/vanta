const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const enamels = require("../lib/enamels");
const optics = require("../lib/bells/optics");
const pendulums = require("../lib/bells/pendulum");
const { DOMAIN, createBell, insideRows, outsideRows, spin } = require("../lib/bells/profiles");
const { createPrograms } = require("../lib/bells/shaders");
const view = require("../lib/bells/view");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const near = (actual, expected, within = 1e-3) =>
  assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);

const NOTES = [["writing", 4], ["instruments", 5], ["worlds", 6], ["art", 8], ["music", 3]];
const BELLS = NOTES.map(([id, harmonic]) => createBell(id, harmonic));
// The cords as the page hangs them, in metres.
const hang = (bell) => pendulums.createPendulum(bell, 0.044 + (0.375 * 3) / bell.harmonic);
const { STEP, advance, collide, createDraught, energy, middleOf, middleSpeed, strike, unit } = pendulums;
const leaning = (swing) => { const [x, y, z] = middleOf(swing, [0, 0, 0]); return (Math.atan2(Math.hypot(x, z), -y) * 180) / Math.PI; };

// Shape -------------------------------------------------------------------

test("a spun outline weighs what the solid does", () => {
  const steps = 400;
  const half = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = -Math.PI / 2 + (i / steps) * Math.PI;
    return { r: 2 * Math.cos(angle), y: 2 * Math.sin(angle) };
  });
  const ball = spin(half);
  near(ball.volume, (4 / 3) * Math.PI * 8, 0.01);
  near(ball.along / ball.volume, (2 / 5) * 4, 0.01);
  near(ball.about / ball.volume, (2 / 5) * 4, 0.01);
});

test("each bell fills the still it stands in for, a millimetre to the pixel", () => {
  const source = read("components/ChimeStage.js");
  BELLS.forEach((bell) => {
    const [width, height] = bell.size;
    assert.match(source, new RegExp(`${bell.id}: \\[${width}, ${height}\\]`));
    // The size of a lossy WebP with transparency is in its VP8X chunk.
    const file = fs.readFileSync(path.join(__dirname, "..", "public", "chimes", `${bell.id}.webp`));
    assert.equal(file.toString("latin1", 12, 16), "VP8X");
    assert.deepEqual([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1], [width, height]);
    const across = bell.widest * 2000;
    assert.ok(across <= width && across > width - 10, `${bell.id} is ${across} mm across`);
    const down = (bell.tongue.hinge + bell.tongue.reach + bell.tongue.tall) * 1000;
    assert.ok(down <= height && down > height - 8, `${bell.id} hangs ${down} mm`);
    assert.ok(bell.widest < DOMAIN.radius && bell.floor > DOMAIN.bottom);
  });
});

test("every normal on an outline is a unit one, and the light's patches face the right way", () => {
  BELLS.forEach((bell) => {
    [bell.glass, ...bell.metal].forEach(({ points }) => points.forEach(({ nr, ny }) => near(Math.hypot(nr, ny), 1, 1e-6)));
    outsideRows(bell, 26).forEach(({ r, nr }) => assert.ok(r > 0 && nr >= -0.3));
    insideRows(bell, 26).forEach(({ r, nr }) => assert.ok(r > 0 && nr <= 0.3));
  });
});

test("pleats are a whole number of times the note's lobes, and shallow enough to hold a reflection", () => {
  BELLS.forEach((bell) => {
    assert.equal(bell.pleats % bell.harmonic, 0);
    bell.glass.points.slice(0, bell.glass.points.length / 2).forEach(({ r, y }) => {
      const slope = (bell.pleatAt(y) * bell.pleats) / r;
      assert.ok(slope >= 0 && slope < 0.33, `${bell.id} tips ${slope}`);
    });
  });
});

// Motion ------------------------------------------------------------------

test("with nothing to rub against, a swinging bell keeps its energy", () => {
  BELLS.forEach((bell) => {
    const swing = hang(bell);
    const rest = energy(swing);
    swing.friction = [0, 0, 0];
    swing.side = 0;
    swing.q[0] = unit([0.3, -1, 0.2]);
    const given = energy(swing) - rest;
    for (let i = 0; i < 8 / STEP; i += 1) advance(swing);
    near((energy(swing) - rest) / given, 1, 1e-3);
    swing.q.forEach((link) => near(Math.hypot(...link), 1, 1e-9));
  });
});

test("a longer cord swings slower, by the root of its length", () => {
  const beats = BELLS.map((bell) => {
    const swing = hang(bell);
    strike(swing, [0, 0, -0.8]);
    const crossings = [];
    let last = 0;
    for (let i = 0; crossings.length < 5; i += 1) {
      advance(swing);
      const [, , z] = middleOf(swing, [0, 0, 0]);
      if (last < 0 && z >= 0) crossings.push(i * STEP);
      last = z;
    }
    const simple = 2 * Math.PI * Math.sqrt((swing.cord + swing.middle) / pendulums.GRAVITY);
    const beat = (crossings[4] - crossings[0]) / 4;
    near(beat / simple, 1, 0.09);
    return { beat, cord: swing.cord };
  });
  const byCord = [...beats].sort((a, b) => a.cord - b.cord);
  assert.ok(byCord[0].beat < byCord[4].beat);
});

test("a strike swings a bell the way it was pushed, and it comes to rest", () => {
  const swing = hang(BELLS[4]);
  strike(swing, [1.2, 0, 0]);
  near(middleSpeed(swing, swing.v)[1], 0, 1e-9);
  assert.ok(middleSpeed(swing, swing.v)[0] > 0);
  let first = 0;
  for (let i = 0; i < 2 / STEP; i += 1) { advance(swing); first = Math.max(first, leaning(swing)); }
  assert.ok(first > 1.5, `it swings ${first} degrees`);
  for (let i = 0; i < 60 / STEP; i += 1) advance(swing);
  assert.ok(leaning(swing) < first * 0.3, `and settles to ${leaning(swing)}`);
});

test("the draught sways every bell a little and none of them far", () => {
  const air = createDraught();
  const swings = BELLS.map(hang);
  const sums = swings.map(() => 0);
  const most = swings.map(() => 0);
  const steps = 40 / STEP;
  for (let i = 0; i < steps; i += 1) {
    air.advance(STEP);
    swings.forEach((swing, k) => {
      advance(swing, { wind: air.at((k - 2) * 0.53) });
      const lean = leaning(swing);
      sums[k] += lean * lean;
      most[k] = Math.max(most[k], lean);
    });
  }
  sums.forEach((sum, k) => {
    const usual = Math.sqrt(sum / steps);
    assert.ok(usual > 0.3 && usual < 2.2, `${NOTES[k][0]} usually leans ${usual} degrees`);
    assert.ok(most[k] < 5, `${NOTES[k][0]} once leaned ${most[k]} degrees`);
  });
});

test("two bells that meet part again with no more than they brought", () => {
  const [a, b] = [hang(BELLS[1]), hang(BELLS[2])];
  const [left, right] = [[-0.12, 0, 0], [0.12, 0, 0]];
  strike(a, [1.5, 0, 0]);
  const brought = energy(a) + energy(b);
  assert.ok(collide(a, left, b, right, 0.2401) > 0);
  assert.ok(energy(a) + energy(b) <= brought + 1e-9);
  assert.ok(middleSpeed(b, b.v)[0] > middleSpeed(a, a.v)[0], "they are parting");
});

// Light -------------------------------------------------------------------

test("a black body is red when it is cool and blue when it is hot", () => {
  const [warm, , hot] = [2000, 5000, 12000].map(optics.blackBody);
  assert.ok(warm[0] > warm[1] && warm[1] > warm[2]);
  assert.ok(hot[2] > hot[0]);
  [warm, hot].forEach((colour) => near(optics.luminance(colour), 1, 1e-9));
  optics.blackBody(6500).forEach((channel) => near(channel, 1, 0.06));
});

test("gold is gold: Fresnel facing it, and everything at a grazing angle", () => {
  const facing = optics.GILT_N.map((n, i) => optics.conductor(1, n, optics.GILT_K[i]));
  facing.forEach((share, i) => {
    const [n, k] = [optics.GILT_N[i], optics.GILT_K[i]];
    near(share, ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k), 1e-9);
  });
  assert.ok(facing[0] > 0.9 && facing[2] < 0.45);
  optics.GILT_N.forEach((n, i) => near(optics.conductor(1e-6, n, optics.GILT_K[i]), 1, 1e-4));
  // The shader is handed the same numbers.
  const { draw } = createPrograms(DOMAIN);
  assert.ok(draw.includes(`const N = vec3f(${optics.GILT_N.join(", ")});`));
  assert.ok(draw.includes(`const K = vec3f(${optics.GILT_K.join(", ")});`));
});

test("a scattering layer gives back all it is given, or less if it absorbs", () => {
  const clear = optics.layer(0, 1000, 0.004);
  near(clear.reflect + clear.transmit, 1, 1e-12);
  const tinted = optics.layer(40, 1000, 0.004);
  assert.ok(tinted.reflect + tinted.transmit < 1 && tinted.reflect > 0 && tinted.transmit > 0);
  const light = optics.blackBody(5000);
  NOTES.forEach(([id]) => {
    const { reflect, transmit, lining } = optics.createGlass(enamels[id].lamp, 0.004, light);
    reflect.forEach((back, i) => {
      assert.ok(back > 0 && transmit[i] > 0 && back + transmit[i] < 1, `${id} makes light`);
      assert.ok(lining + transmit[i] <= 1);
    });
  });
});

test("a lit bell comes out the colour its name is printed in, without being told", () => {
  const light = optics.blackBody(5000);
  const toLinear = (hex) => [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const direction = (colour) => { const size = Math.hypot(...colour); return colour.map((channel) => channel / size); };
  NOTES.forEach(([id]) => {
    const { transmit } = optics.createGlass(enamels[id].lamp, 0.004, light);
    const lit = direction(light.map((channel, i) => channel * transmit[i]));
    const ink = direction(toLinear(enamels[id].ink));
    const alike = lit.reduce((sum, channel, i) => sum + channel * ink[i], 0);
    assert.ok(alike > 0.94, `${id} is ${alike} like its ink`);
  });
});

test("the five lamps are trimmed to be equally bright", () => {
  const light = optics.blackBody(5000);
  NOTES.forEach(([id]) => {
    const { transmit, lining, trim } = optics.createGlass(enamels[id].lamp, 0.004, light);
    near(trim * optics.luminance(light.map((channel, i) => (channel * transmit[i]) / (1 - lining))), 1, 1e-9);
  });
});

// The first person --------------------------------------------------------

const PAGE = { width: 1440, height: 900, metres: 0.0021, middle: 720, above: 0, canvas: { x: 0, y: 0, width: 1440, height: 540 } };

test("what hangs in the plane of the window lands on its own pixel, however you lean", () => {
  [[0, 0], [0.2, -0.1]].forEach((lean) => {
    [0, 130].forEach((above) => {
      const eye = view.throughWindow({ ...PAGE, above, lean });
      const [u, v] = view.project(eye, [0.63, -0.55, 0]);
      near(u * 1440, 720 + 0.63 / 0.0021, 1e-6);
      near(v * 540, 0.55 / 0.0021 - above, 1e-6);
    });
  });
});

test("leaning looks round the side of what is behind the glass", () => {
  const at = (lean) => view.project(view.throughWindow({ ...PAGE, lean }), [0, -0.5, -0.4])[0];
  assert.ok(at([0.2, 0]) > at([0, 0]), "something behind follows the eye");
});

test("you are never further back than the wall behind you", () => {
  assert.equal(view.throughWindow({ ...PAGE, height: 4000 }).eye[2], view.FARTHEST);
  near(view.throughWindow({ ...PAGE, height: 600 }).eye[2], 600 * 0.0021 * view.STANDOFF, 1e-9);
});

test("stepping through the window starts at the page and ends in the room", () => {
  const from = view.throughWindow(PAGE);
  const to = view.standing({ eye: [0, -0.45, 1.7], yaw: 0, pitch: 0, tall: 1, aspect: 1.6, sink: 0.3 });
  assert.equal(view.between(from, to, 0), from);
  assert.equal(view.between(from, to, 1), to);
  const probe = [0.4, -0.6, 0];
  const [a, b] = [view.project(from, probe), view.project(view.between(from, to, 1e-5), probe)];
  a.forEach((value, i) => near(value, b[i], 1e-3));
  // A sunk picture is moved, not tipped: a cord stays upright in it.
  const [top, low] = [view.project(to, [1, 0, 0]), view.project(to, [1, -0.8, 0])];
  near(top[0], low[0], 1e-9);
});

// Promises ----------------------------------------------------------------

test("the shaders are whole", () => {
  Object.entries(createPrograms(DOMAIN)).forEach(([name, source]) => {
    assert.doesNotMatch(source, /undefined|NaN|\$\{/, name);
    assert.doesNotMatch(source, /DOMAIN_(RADIUS|TOP_Y|HEIGHT|CASING|OPAL)\b/, `${name} was sent without its measurements`);
    const count = (mark) => source.split(mark).length;
    assert.equal(count("{"), count("}"), name);
  });
});

test("the page never waits for the bells, and never needs them", () => {
  const stage = read("components/ChimeStage.js");
  assert.match(stage, /await import\("\.\.\/lib\/bells\/session"\)/);
  assert.doesNotMatch(stage, /^import .*bells/m);
  assert.match(stage, /<canvas[^>]*aria-hidden="true"/);
  assert.match(read("lib/bells/session.js"), /await import\("\.\/renderer"\)/);
  // Drawn from nothing: no library, and no picture of light.
  ["renderer", "session", "shaders"].forEach((file) => assert.doesNotMatch(read(`lib/bells/${file}.js`), /from "three|\.(hdr|exr|webp|png|jpg)"/));
});
