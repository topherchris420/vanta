// From links to something that can be drawn: where each bell's crown is, which
// way its three axes point, and where the tongue hangs.

const { crownOf, unit } = require("./pendulum");

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const poseOf = (pendulum, pivot, ringing = 0) => {
  const [, hang, tongue] = pendulum.q;
  const up = hang.map((value) => -value);
  const side = unit(cross(up, [0, 0, 1]));
  const front = cross(side, up);
  const [c, s] = [Math.cos(pendulum.twist), Math.sin(pendulum.twist)];
  const x = side.map((value, i) => value * c + front[i] * s);
  const z = front.map((value, i) => value * c - side[i] * s);
  const crown = crownOf(pendulum, pivot);
  return {
    pivot,
    crown,
    axes: [x, up, z],
    hinge: crown.map((value, i) => value + hang[i] * pendulum.hinge),
    tongue: [...tongue],
    ringing,
  };
};

module.exports = { poseOf };
