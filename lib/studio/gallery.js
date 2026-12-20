// Each pedestal has a single footprint, sight line and entry in the Index.
const { experiments } = require("../../data/experiments");

const plinths = [
  { id: "experiment-cabinet", title: "Open experiments", verb: "Play the experiment cabinet",
    at: [6.57, -1.62], stand: [5.14, -1.45] },
  { id: "portrait-relief", title: "The parted portrait", verb: "Part the painted portrait",
    at: [5.26, -5.12], stand: [5.84, -3.68], panel: 0,
    control: "Separate the layers", text: "Slide the band of red away from the face. Turn the stack to see where the colours meet at the back." },
  { id: "green-folds", title: "Green Machine in leaf", verb: "Unfold Green Machine",
    at: [8.63, -7.94], stand: [7.75, -6.65], panel: 1,
    control: "Open the leaves", text: "Each blade carries a cutting from the cover painting. Spread the blades to fan out its red vein." },
  { id: "copper-bloom", title: "Circular bloom in copper", verb: "Turn the copper bloom",
    at: [8.94, -4.64], stand: [7.75, -3.75], panel: 2,
    control: "Tilt the rings", text: "Line up the brass pins with the spokes of the 432 Hz print. Tilt the inner rings to give the pattern depth." },
];

// Keep the complete experiments on their original routes. The cabinet gives
// each a physical study, including all three scores in Autopoiesis.
const studies = [
  ["viii", "Borrowed Consonants", "Separate a note's attack from its voice.", "What the Eye Owes"],
  ["ix", "After You", "Pass a fold from one painted card to the other.", "A Walk for Two Cards"],
  ["x", "The Fifth String", "Draw a thread through five prints and hear the book in stereo.", "Between Two Ears"],
];
const forms = {
  "/monochord": "string", "/second-hearing": "echo", "/seventy-two": "seals",
  "/riemann": "spectrum", "/nine-fourths": "matrix", "/research/sum-first": "modes",
  "/research/listening-to-control": "traces",
};

const cabinet = experiments.flatMap(entry => {
  if (entry.href === "/autopoiesis") {
    return studies.map(([form, title, action, film]) => ({
      form, title, action, film, href: entry.href + "#" + form,
    }));
  }
  return [{ ...entry, form: forms[entry.href] }, ...(entry.companion ? [
    { ...entry.companion, action: entry.companion.description, form: "return" },
  ] : [])];
});
cabinet.push({ form: "held", title: "The Held Note", href: "/held-note", action: "Hear what each note carries into the next." });

const galleryObjects = plinths.map(({ id, title, verb, at: [x, z], stand, panel }) => {
  const length = Math.hypot(stand[0] - x, stand[1] - z);
  const view = distance => ({
    eye: [x + (stand[0] - x) * distance / length, 1.46, z + (stand[1] - z) * distance / length],
    look: [x, 1.31, z],
  });
  return {
    id, title, verb, kind: "sculpture", room: "art", ref: panel == null ? {} : { panel },
    anchor: [x, 1.36, z], hit: { c: [x, 1.12, z], s: [.8, 1.34, .8] },
    stand, view: view(1.33), portraitView: view(1.98), portraitMaxAspect: 1.02,
  };
});

module.exports = { plinths, cabinet, galleryObjects };
