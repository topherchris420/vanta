// Plan view in metres. Each loose piece of paper is wired down to a
// sounding point on the floor. Keep the eye, the ear and the wires together.
const { centres } = require("./folds");
const listener = (seat) => seat * 1.88;
const pins = centres.map(([x, y]) => [(x - 500) / 259 * 2.32, 1.97 + (y - 500) / 210 * 0.71]);

// The first and second five-note phrases open the left and right walls.
// Taking a cut out of a phrase moves its wall half a metre farther away.
function boards(notes) {
  return [-1, 1].map((sign, i) => {
    const group = notes.slice(i * 5, i * 5 + 5);
    return sign * (3.34 + group.filter((note) => !note).length * 0.51);
  });
}

module.exports = { listener, pins, boards };
