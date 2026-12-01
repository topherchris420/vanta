const OPEN_HZ = 220;
const INTERVALS = Object.freeze([
  { id: "open", name: "Open string", parts: [1, 1], degree: "Do" },
  { id: "fourth", name: "Perfect fourth", parts: [3, 4], degree: "Fa" },
  { id: "fifth", name: "Perfect fifth", parts: [2, 3], degree: "Sol" },
  { id: "octave", name: "Octave", parts: [1, 2], degree: "Do" },
].map(({ parts, ...entry }) => Object.freeze({ ...entry, parts: Object.freeze(parts) })));

const HALL = Object.freeze({
  Do: { name: "Red", ink: "#a92632" },
  Fa: { name: "Green", ink: "#1b704f" },
  Sol: { name: "Blue", ink: "#205b92" },
});
Object.values(HALL).forEach(Object.freeze);
const DEFAULT_INKS = Object.freeze({ Do: "#83475f", Fa: "#986115", Sol: "#126c68" });

function interval(id) {
  const entry = INTERVALS.find(item => item.id === id);
  if (!entry) throw new RangeError("Unknown monochord interval");
  const [numerator, denominator] = entry.parts;
  return {
    ...entry,
    length: numerator / denominator,
    lengthText: `${numerator}/${denominator}`,
    ratioText: `${denominator}:${numerator}`,
    hz: (OPEN_HZ * denominator) / numerator,
  };
}

// Colors never enter the playable plan. Two plucks leave time to hear the relation.
function playbackPlan(id, compare = false) {
  const { hz } = interval(id);
  return compare ? [{ hz: OPEN_HZ, at: 0 }, { hz, at: 0.83 }] : [{ hz, at: 0 }];
}

module.exports = { OPEN_HZ, INTERVALS, HALL, DEFAULT_INKS, interval, playbackPlan };
