// What the studio computer opens for 1912: A Name in October, always the one
// at /boat-deck. The site's own WebGPU engine draws it; where a browser
// cannot run that, the same game is asked for in its plainer WebGL picture.
// The desktop holds one frame and walks this list.
//
// Production serves the clean addresses; a plain static file server may have
// each page only under its literal filename. `marker` is an element of the
// page's own static HTML: a frame without it is somebody's "not found".
const marker = 'meta[name="vanta-recording"]';
const SOURCES = ["/boat-deck", "/boat-deck.html", "/boat-deck?engine=webgl", "/boat-deck.html?engine=webgl"].map((src) => ({ src, marker }));
const PLAIN = 2;

// From the frame to the desktop.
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

// No answer in time is not a no: the studio's room may be keeping the GPU
// busy. The deck then opens as it is, and waits for the GPU itself.
async function chooseSource(gpu, { timeout = 3000 } = {}) {
  if (!gpu) return PLAIN;
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, timeout, true);
  });
  const usable = await Promise.race([hardwareAdapter(gpu), late]);
  clearTimeout(timer);
  return usable ? 0 : PLAIN;
}

// Whether the deck's status means it should be opened again in the plainer
// picture. (On "fallback" it goes on in WebGL by itself.) Once it has
// started, an error stays on its own page: nobody is thrown out of play.
const cannotDraw = ({ phase }, started) => phase === "error" && !started;

module.exports = { MESSAGES, PLAIN, SOURCES, cannotDraw, chooseSource, nextSource };
