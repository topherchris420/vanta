// The first person. The screen is a window and the bells hang behind it, in
// metres. The picture is worked out from where an eye in front of the middle
// of the screen would really be, so a bell high on the page is seen from
// below, and scrolling or leaning changes what can be seen round the side of
// it. Anything standing in the plane of the window lands on exactly the pixel
// the layout gave it, which is what keeps the labels under the bells.
//
// A view is an eye and a rectangle it looks through: `corner`, `right` and
// `down` are the top left of that rectangle and its two edges.

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((value) => value / l); };

// How far back the eye is, in heights of the window. A laptop on a desk and a
// phone in the hand both come out at a little over two. On a very tall window
// that would put your back through the wall behind you, so it stops there.
const STANDOFF = 2.2;
const FARTHEST = 4;

// The page seen through its window. Everything but `metres` (per pixel) and
// `lean` is in pixels: `middle` is where the middle of the row falls across
// the window, `above` how far the top of the page has scrolled above it, and
// `canvas` the part being drawn, both measured from the window's top left.
const throughWindow = ({ width, height, metres, middle, above, canvas, lean = [0, 0] }) => {
  const at = (x, y) => [(x - middle) * metres, -(y + above) * metres, 0];
  const distance = Math.min(FARTHEST, height * metres * STANDOFF);
  const eye = add(at(width / 2, height / 2), [lean[0], lean[1], distance]);
  const corner = at(canvas.x, canvas.y);
  return {
    eye,
    corner,
    right: [canvas.width * metres, 0, 0],
    down: [0, -canvas.height * metres, 0],
  };
};

// Someone standing in the room, turned by `yaw` and `pitch`. `sink` slides the
// picture down without tipping it, as a view camera does, so that there is
// floor to see and the cords still hang straight.
const standing = ({ eye, yaw, pitch, tall, aspect, sink = 0 }) => {
  const ahead = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const side = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = cross(side, ahead);
  const h = Math.tan(tall / 2);
  const w = h * aspect;
  return {
    eye,
    corner: add(add(add(eye, ahead), side, -w), up, h - sink),
    right: side.map((value) => value * 2 * w),
    down: up.map((value) => value * -2 * h),
  };
};

// The same picture with its rectangle one metre from the eye.
const atOneMetre = ({ eye, corner, right, down }) => {
  const face = unit(cross(right, down));
  const distance = Math.abs(dot(add(corner, eye, -1), face)) || 1;
  const pull = (edge) => edge.map((value) => value / distance);
  return { eye, corner: add(eye, add(corner, eye, -1), 1 / distance), right: pull(right), down: pull(down) };
};

// Climbing through the window: one view becoming the other.
const between = (from, to, t) => {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const [a, b] = [atOneMetre(from), atOneMetre(to)];
  const eye = mix(a.eye, b.eye, t);
  const offset = (view) => add(view.corner, view.eye, -1);
  return { eye, corner: add(eye, mix(offset(a), offset(b), t)), right: mix(a.right, b.right, t), down: mix(a.down, b.down, t) };
};

const rayThrough = ({ eye, corner, right, down }, u, v) =>
  unit(add(add(add(corner, right, u), down, v), eye, -1));

// Rows of the matrix that turns a point less the eye into (u w, v w, w).
const toScreen = ({ eye, corner, right, down }) => {
  const depth = add(corner, eye, -1);
  const volume = dot(right, cross(down, depth));
  return [cross(down, depth), cross(depth, right), cross(right, down)].map((row) => row.map((value) => value / volume));
};

const project = (view, point) => {
  const from = add(point, view.eye, -1);
  const [u, v, w] = toScreen(view).map((row) => dot(row, from));
  return w > 0 ? [u / w, v / w] : null;
};

module.exports = { FARTHEST, STANDOFF, between, project, rayThrough, standing, throughWindow, toScreen };
