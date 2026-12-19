// The open experiments: pages a visitor can play with on their own.
//
// The home page shelf lists them from here, and each page takes its title,
// description and share card from here, so a page can't be added in one
// place and forgotten in another. The sitemap includes all open experiments.
//
// - `action` is the shelf line: what you can do there, in a sentence.
// - `description` is what search results and link previews show. It has to
//   fit a search snippet (160 characters).

const experiments = [
  {
    href: "/monochord",
    title: "The Monochord",
    action: "Hear what happens when you shorten a string, then give the notes new colors.",
    description:
      "Pluck one virtual string. Hear the octave, fifth and fourth, then change the colors without changing the pitch.",
  },
  {
    href: "/second-hearing",
    title: "The Second Hearing",
    action: "Listen twice and compare what caught your attention.",
    description: "A seven-second listening piece about how a question shapes what you notice.",
    // A public companion piece, separate from the numbered series.
    companion: Object.freeze({
      title: "The Returning Note",
      href: "/returning-note",
      description: "Listen to the same opening with two different endings.",
    }),
  },
  {
    href: "/seventy-two",
    title: "Seventy-Two",
    action: "Strike the Goetia's seventy-two seals, each in the metal its rank is given.",
    description:
      "Hear the seventy-two spirits of the Goetia as seventy-two steps of one octave, each seal struck in the metal the book gives its rank.",
  },
  {
    href: "/riemann",
    title: "The Music of the Primes",
    action: "Isolate a zero, then hear it against the full spectrum.",
    description:
      "Hear the spectral relationship between prime powers and Riemann zeta zeros in Vanta.",
  },
  {
    href: "/nine-fourths",
    title: "The Geometry of Computation",
    action: "Change a matrix and compare two ways of finding the same product.",
    description:
      "Explore matrix multiplication, tensor contraction and the sound of an exact product.",
  },
  {
    href: "/research/sum-first",
    title: "Sum First",
    action: "Change the number of modes and see when the order of operations matters.",
    description:
      "An interactive reproduction of a finite mode sum from Chandrasekaran's null-cone quantization preprint.",
  },
  {
    href: "/research/listening-to-control",
    title: "Listening to Control",
    action: "Switch between three control styles and compare the traces they leave.",
    description: "Hear three scripted Pine Gap simulation policies tune the same terminal.",
  },
  {
    href: "/autopoiesis",
    title: "Autopoiesis",
    action: "Give away a note by lifting a fold from a portrait.",
    description: "Play After You and Borrowed Consonants, two studies in recursive expression. A painted note can travel to another listener in an ordinary image.",
  },
];

experiments.forEach(Object.freeze);
Object.freeze(experiments);

function experimentAt(href) {
  const entry = experiments.find((item) => item.href === href);
  if (!entry) throw new Error(`No experiment at ${href}. Add it to data/experiments.js.`);
  return entry;
}

// The shelf is also a series, read in this order: from one string to the
// primes, to the arithmetic of a product, to the traces control leaves. Each
// page names its place and hands on to the next; the last returns to the first.
function seriesAt(href) {
  const index = experiments.indexOf(experimentAt(href));
  const total = experiments.length;
  return {
    number: index + 1,
    total,
    previous: experiments[(index - 1 + total) % total],
    next: experiments[(index + 1) % total],
  };
}

module.exports = { experiments, experimentAt, seriesAt };
