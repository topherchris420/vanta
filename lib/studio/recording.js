// What the studio computer opens for 1912: A Name in October, drawn by the
// site's own WebGPU engine, or the Godot export (WebGL 2) in a browser that
// cannot run it. The desktop holds one frame and walks this list.
//
// Production serves the clean addresses; a plain static file server may have
// each page only under its literal filename. `marker` is an element of the
// page's own static HTML: a frame without it is somebody's "not found".
const boatDeck = 'meta[name="vanta-recording"]';
const SOURCES = [
  { edition: "obscura", src: "/boat-deck", marker: boatDeck },
  { edition: "obscura", src: "/boat-deck.html", marker: boatDeck },
  { edition: "godot", src: "/studio/folio/game", marker: "#canvas" },
  { edition: "godot", src: "/studio/folio/game.html", marker: "#canvas" },
];
const GODOT = SOURCES.findIndex(({ edition }) => edition === "godot");

// From the frame to the desktop. The first three are the Godot shell's too.
const MESSAGES = {
  ready: "vanta:recording-ready",
  returned: "vanta:recording-returned",
  close: "vanta:close-recording",
  unsupported: "vanta:recording-unsupported",
};

const nextSource = (index) => Math.min(index + 1, SOURCES.length - 1);

// Having navigator.gpu is not enough: the browser may block the GPU, or
// answer with a software adapter that takes seconds over a frame.
async function hardwareAdapter(gpu) {
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
    return Boolean(adapter) && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
  } catch {
    return false;
  }
}

async function chooseSource(gpu, { timeout = 3000 } = {}) {
  if (!gpu) return GODOT;
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, timeout, false);
  });
  const usable = await Promise.race([hardwareAdapter(gpu), late]);
  clearTimeout(timer);
  return usable ? 0 : GODOT;
}

// Whether the deck's status means Godot should take over. Once the deck has
// started, an error stays on its own page: nobody is moved to another game
// in the middle of play.
const cannotDraw = ({ phase }, started) => phase === "fallback" || (phase === "error" && !started);

module.exports = { GODOT, MESSAGES, SOURCES, cannotDraw, chooseSource, nextSource };
