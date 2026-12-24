// How a bell hangs. Each is three links end to end: the cord, the bell on the
// end of it, and the tongue on the end of that. Every link is a unit vector
// free to point anywhere, so a bell can swing towards you as well as across,
// and nothing is assumed small.
//
// With x the positions and q the links, the kinetic energy is
// 1/2 sum M_ij (q_i' . q_j') and gravity pulls each link with G_i. Lagrange's
// equations with |q_i| = 1 give, for each link i,
//
//   M_ii (q_i'' + |q_i'|^2 q_i) + P_i sum_(j != i) M_ij q_j'' = P_i F_i
//
// where P_i removes the part along the link. That is nine linear equations,
// solved afresh four times a step.

const GRAVITY = 9.81;
const DOWN = [0, -1, 0];
const STEP = 1 / 240;
const LINKS = 3;

// Air, and how much of it a bell and its cord disturb.
const AIR = 1.2;
const DRAG = 0.9;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => scale(a, 1 / (length(a) || 1));
const across = (v, q) => add(v, q, -dot(v, q));

// Gaussian elimination with pivoting, in place. `rows` is n by n+1.
const solve = (rows) => {
  const n = rows.length;
  for (let i = 0; i < n; i += 1) {
    let pivot = i;
    for (let k = i + 1; k < n; k += 1) if (Math.abs(rows[k][i]) > Math.abs(rows[pivot][i])) pivot = k;
    [rows[i], rows[pivot]] = [rows[pivot], rows[i]];
    for (let k = i + 1; k < n; k += 1) {
      const factor = rows[k][i] / rows[i][i];
      if (factor) for (let j = i; j <= n; j += 1) rows[k][j] -= factor * rows[i][j];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = rows[i][n];
    for (let j = i + 1; j < n; j += 1) sum -= rows[i][j] * x[j];
    x[i] = sum / rows[i][i];
  }
  return x;
};

// `body` and `tongue` come from createBell; `cord` is its length in metres.
const createPendulum = ({ body, tongue, widest, floor }, cord) => {
  const m2 = body.mass;
  const m3 = tongue.mass;
  const inertia = [
    [(m2 + m3) * cord * cord, (m2 * body.middle + m3 * tongue.hinge) * cord, m3 * tongue.reach * cord],
    [0, m2 * body.middle ** 2 + body.across + m3 * tongue.hinge ** 2, m3 * tongue.hinge * tongue.reach],
    [0, 0, m3 * tongue.reach ** 2 + tongue.across],
  ];
  inertia[1][0] = inertia[0][1];
  inertia[2][0] = inertia[0][2];
  inertia[2][1] = inertia[1][2];
  return {
    cord,
    middle: body.middle,
    hinge: tongue.hinge,
    reach: tongue.reach,
    mass: m2 + m3,
    inertia,
    weight: [(m2 + m3) * cord, m2 * body.middle + m3 * tongue.hinge, m3 * tongue.reach],
    along: body.along,
    // The side a bell shows the wind.
    side: 2 * widest * -floor * 0.72,
    // The hinges are not quite frictionless.
    friction: [0.24 * inertia[0][0], 0.02 * inertia[1][1], 1.4 * inertia[2][2]],
    q: [[...DOWN], [...DOWN], [...DOWN]],
    v: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
    twist: 0,
    spin: 0,
  };
};

// Solve M x = P f for the parts of x across each link, and any curving `bend`
// the constraint asks for.
const respond = ({ inertia }, q, f, bend) => {
  const rows = Array.from({ length: LINKS * 3 }, () => new Array(LINKS * 3 + 1).fill(0));
  for (let i = 0; i < LINKS; i += 1) {
    const force = across(f[i], q[i]);
    for (let a = 0; a < 3; a += 1) {
      const row = rows[i * 3 + a];
      row[9] = force[a] - (bend ? inertia[i][i] * bend[i] * q[i][a] : 0);
      for (let j = 0; j < LINKS; j += 1) {
        for (let b = 0; b < 3; b += 1) {
          const same = a === b ? 1 : 0;
          row[j * 3 + b] = inertia[i][j] * (i === j ? same : same - q[i][a] * q[i][b]);
        }
      }
    }
  }
  const x = solve(rows);
  return [x.slice(0, 3), x.slice(3, 6), x.slice(6, 9)];
};

const acceleration = (bell, q, v, push) => {
  const [hang, hinge, tip] = bell.friction;
  const turn = add(v[0], v[1], -1);
  const swing = add(v[1], v[2], -1);
  const force = [
    add(add(add(scale(DOWN, GRAVITY * bell.weight[0]), v[0], -hang), turn, -hinge), push, bell.cord),
    add(add(add(scale(DOWN, GRAVITY * bell.weight[1]), turn, hinge), swing, -tip), push, bell.middle),
    add(scale(DOWN, GRAVITY * bell.weight[2]), swing, tip),
  ];
  return respond(bell, q, force, v.map((speed) => dot(speed, speed)));
};

const middleSpeed = (bell, v) => add(scale(v[0], bell.cord), v[1], bell.middle);

// One step of fourth-order Runge and Kutta. `push` is an outside force on the
// middle of the bell, in newtons; `wind` the air's velocity there.
const advance = (bell, { push = [0, 0, 0], wind = [0, 0, 0], torque = 0 } = {}, dt = STEP) => {
  const slope = (q, v) => {
    const past = add(wind, middleSpeed(bell, v), -1);
    const force = add(push, past, 0.5 * AIR * DRAG * bell.side * length(past));
    return acceleration(bell, q, v, force);
  };
  const shift = (from, by, k) => from.map((a, i) => add(a, by[i], k));
  const { q, v } = bell;
  const a1 = slope(q, v);
  const v2 = shift(v, a1, dt / 2);
  const q2 = shift(q, v, dt / 2);
  const a2 = slope(q2, v2);
  const v3 = shift(v, a2, dt / 2);
  const q3 = shift(q, v2, dt / 2);
  const a3 = slope(q3, v3);
  const v4 = shift(v, a3, dt);
  const q4 = shift(q, v3, dt);
  const a4 = slope(q4, v4);
  for (let i = 0; i < LINKS; i += 1) {
    const move = add(add(add(v[i], v2[i], 2), v3[i], 2), v4[i]);
    const gain = add(add(add(a1[i], a2[i], 2), a3[i], 2), a4[i]);
    q[i] = unit(add(q[i], move, dt / 6));
    v[i] = across(add(v[i], gain, dt / 6), q[i]);
  }
  // The cord is laid, so it winds and unwinds slowly under the bell.
  const stiff = bell.along * (2 * Math.PI / 6.4) ** 2;
  bell.spin += ((torque - stiff * bell.twist) / bell.along - 0.22 * bell.spin) * dt;
  bell.twist += bell.spin * dt;
};

// A blow: momentum given to the bell `below` its crown, `off` its axis.
const strike = (bell, momentum, below = bell.middle, off = 0) => {
  const change = respond(bell, bell.q, [scale(momentum, bell.cord), scale(momentum, below), [0, 0, 0]]);
  bell.v = bell.v.map((speed, i) => across(add(speed, change[i]), bell.q[i]));
  bell.spin += (off * length(momentum)) / bell.along;
};

const crownOf = (bell, pivot) => add(pivot, bell.q[0], bell.cord);
const middleOf = (bell, pivot) => add(crownOf(bell, pivot), bell.q[1], bell.middle);

const energy = (bell) => {
  let total = 0;
  for (let i = 0; i < LINKS; i += 1) {
    total -= GRAVITY * bell.weight[i] * dot(bell.q[i], DOWN);
    for (let j = 0; j < LINKS; j += 1) total += 0.5 * bell.inertia[i][j] * dot(bell.v[i], bell.v[j]);
  }
  return total;
};

// Two bells that meet push each other off and lose a little to it.
const collide = (a, pivotA, b, pivotB, reach, bounce = 0.55) => {
  const gap = add(middleOf(b, pivotB), middleOf(a, pivotA), -1);
  gap[1] = 0;
  const apart = length(gap);
  if (apart >= reach || apart === 0) return 0;
  const way = scale(gap, 1 / apart);
  const closing = dot(add(middleSpeed(a, a.v), middleSpeed(b, b.v), -1), way);
  const mass = 1 / (1 / a.mass + 1 / b.mass);
  const impulse = Math.max(0, closing) * (1 + bounce) * mass + (reach - apart) * mass * 0.6;
  strike(a, scale(way, -impulse));
  strike(b, scale(way, impulse));
  return Math.max(0, closing);
};

// The draught in the room: air that wanders at random but never leaves the
// building (an Ornstein-Uhlenbeck walk), crossing the row from one end to the
// other. Seeded, so a rehearsal can be repeated.
const createDraught = ({ strength = 1.9, seed = 1912 } = {}) => {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const SPEED = 0.8;
  const RATE = 60;
  const history = [];
  let now = [0, 0, 0];
  let owed = 0;
  const walk = () => {
    // It forgets where it was heading in about a second.
    const keep = Math.exp(-1 / RATE / 1.1);
    const kick = Math.sqrt(1 - keep * keep);
    now = [now[0] * keep + normal() * kick, 0, now[2] * keep + normal() * kick * 0.8];
    history.unshift(now);
    if (history.length > RATE * 6) history.pop();
  };
  for (let i = 0; i < RATE * 6; i += 1) walk();
  return {
    advance(dt) { owed += dt * RATE; while (owed >= 1) { walk(); owed -= 1; } },
    // The wind at a place along the row, in metres a second.
    at(x) {
      const late = Math.min(history.length - 1, Math.max(0, Math.round(((x + 1.6) / SPEED) * RATE)));
      return scale(history[late], strength);
    },
  };
};

module.exports = {
  DOWN, GRAVITY, STEP, add, advance, collide, createDraught, createPendulum, crownOf, dot, energy, length,
  middleOf, middleSpeed, scale, strike, unit,
};
