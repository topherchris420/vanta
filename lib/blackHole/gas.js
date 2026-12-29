// The gas in the disk, simulated and drawn by Effekseer.
//
// Effekseer (github.com/effekseer/Effekseer, MIT) knows nothing about curved
// space, so it is never put in front of the visitor directly. It draws the disk
// from straight above into a texture, and the shader in hole.js looks that
// texture up wherever a bent ray crosses the disk. One flare therefore appears
// in the disk, in the arch over the shadow and in the photon ring, each at the
// place curved light would show it.
//
// The runtime and the effects are in public/effekseer. scripts/effekseer
// writes the effects, and the Effekseer editor opens them.
import {
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  WebGLRenderTarget,
  Color,
} from "three";
import disk from "./disk.json";

const BASE = "/effekseer/";
const FRAMES_PER_SECOND = 60;
// Long enough for the slowest filaments to have come and gone once.
const WARM_UP_FRAMES = 1500;
// The first frames of a new disk are never seen, so they can be coarse.
const WARM_UP_STEP = 6;
const SEED = 1912;
// The flare's first spark, as authored, is this far round the disk (radians).
const FLARE_START = 2.1;

// One copy of the runtime serves every context on the page. Asking it to start
// twice would replace the module under the contexts already using it.
let runtime = null;

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error(`Could not load ${src}`));
    };
    document.head.appendChild(script);
  });

const fetchBuffer = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.arrayBuffer();
};

const startRuntime = () => {
  runtime ??= (async () => {
    // Fetched here because the runtime does not check the response, and a
    // missing file would leave it waiting for ever.
    const [wasm] = await Promise.all([
      fetchBuffer(`${BASE}effekseer.wasm`),
      window.effekseer ? null : loadScript(`${BASE}effekseer.min.js`),
    ]);
    const url = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
    try {
      await new Promise((resolve, reject) => {
        window.effekseer.initRuntime(url, resolve, () => reject(new Error("Effekseer did not start")));
      });
    } finally {
      URL.revokeObjectURL(url);
    }
    return window.effekseer;
  })().catch((error) => {
    // Let a later visit to the page try again.
    runtime = null;
    throw error;
  });
  return runtime;
};

const loadEffect = async (context, name) => {
  const data = await fetchBuffer(`${BASE}${name}.efkefc`);
  return new Promise((resolve, reject) => {
    let effect = null;
    let ready = false;
    // With its texture already in the browser's hands this is called before
    // loadEffect has returned.
    const onLoad = () => {
      ready = true;
      if (effect) resolve(effect);
    };
    effect = context.loadEffect(
      data,
      1,
      onLoad,
      (reason, path) => reject(new Error(`${name}: ${reason} ${path ?? ""}`)),
      (path) => BASE + path
    );
    if (ready) resolve(effect);
  });
};

// Effekseer opens a sound device as it starts, whether or not an effect makes a
// sound. These make none, and this site opens no device until it is asked to. So
// while `start` runs it is given an audio graph that is only ever worked out on
// paper: complete, silent, and connected to nothing.
const withoutSound = (start) => {
  const names = ["AudioContext", "webkitAudioContext"].filter((name) => name in window);
  const real = names.map((name) => Object.getOwnPropertyDescriptor(window, name));
  const Silent = function SilentAudioContext() {
    const context = new OfflineAudioContext(1, 1, 44100);
    // The runtime resumes it at the first key or click, which this kind refuses.
    context.resume = () => Promise.resolve();
    return context;
  };
  for (const name of names) {
    Object.defineProperty(window, name, { value: Silent, configurable: true, writable: true });
  }
  try {
    return start();
  } finally {
    names.forEach((name, index) => {
      if (real[index]) Object.defineProperty(window, name, real[index]);
      else delete window[name];
    });
  }
};

// Whether this renderer can hold more light than a screen can show, which the
// gas needs: a flare is many times brighter than the disk it sits in.
export const supportsGas = (renderer) =>
  Boolean(renderer.capabilities.isWebGL2 !== false && renderer.extensions.has("EXT_color_buffer_float"));

// In the paired SwiftShader benchmark, full-size redraws were faster in float32.
// Keep the smaller allocation on hardware, on Light, for large exports
// and whenever the backend or either float capability is unavailable.
const gasType = (renderer, size) => {
  if (size !== 1024 || !renderer.extensions.has("EXT_float_blend") ||
      !renderer.extensions.has("OES_texture_float_linear")) return HalfFloatType;
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info && /\bSwiftShader\b/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
      ? FloatType : HalfFloatType;
  } catch {
    // A blocked renderer query must not disable the gas.
    return HalfFloatType;
  }
};

export const createGas = async ({ renderer, size }) => {
  if (!supportsGas(renderer)) throw new Error("No floating-point render targets");
  const effekseer = await startRuntime();

  const target = new WebGLRenderTarget(size, size, {
    type: gasType(renderer, size),
    format: RGBAFormat,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    // Three otherwise generates a full pyramid for the empty allocation.
    // Enable it after the first rasterization, before the texture is sampled.
    generateMipmaps: false,
    depthBuffer: false,
    // The disk is nearly always seen close to edge-on.
    anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
  });

  const context = effekseer.createContext();
  // The runtime puts the WebGL context on window and reads it back while it
  // uploads an effect's texture. Tidied away once the effects have loaded.
  const previousGlobal = Object.getOwnPropertyDescriptor(window, "gl");
  const tidyGlobal = () => {
    if (previousGlobal) Object.defineProperty(window, "gl", previousGlobal);
    else delete window.gl;
  };
  withoutSound(() =>
    context.init(renderer.getContext(), { instanceMaxCount: 2000, squareMaxCount: 32000 })
  );
  // three.js forgets its cached state after each draw instead, which is far
  // cheaper than reading every WebGL parameter back.
  context.setRestorationOfStatesFlag(false);

  const extent = disk.gasExtent;
  const camera = new OrthographicCamera(-extent, extent, extent, -extent, 0.1, 20);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  context.setProjectionMatrix(camera.projectionMatrix.elements);
  context.setCameraMatrix(camera.matrixWorldInverse.elements);

  // Rendering an empty scene is the public way to have three.js rebuild the
  // mipmaps of a target something else has drawn into.
  const nothing = new Scene();
  const clearColor = new Color();

  let disposed = false;
  const release = () => {
    if (disposed) return;
    disposed = true;
    context.stopAll();
    effekseer.releaseContext(context);
    renderer.resetState();
    target.dispose();
  };

  let gas;
  let flare;
  try {
    [gas, flare] = await Promise.all([loadEffect(context, "gas"), loadEffect(context, "flare")]);
  } catch (error) {
    release();
    throw error;
  } finally {
    tidyGlobal();
  }
  renderer.resetState();

  let seed = SEED;
  const play = (effect) => {
    const handle = context.play(effect, 0, 0, 0);
    handle.setRandomSeed(seed);
    seed += 1;
    return handle;
  };

  const advance = (frames, longest = 2) => {
    for (let left = frames; left > 0; left -= longest) context.update(Math.min(left, longest));
  };

  play(gas);
  advance(WARM_UP_FRAMES, WARM_UP_STEP);

  // The archive's first develop() always requests a drawing. Wait until
  // then so we only rasterize the settled disk, even after a clock jump.
  let dirty = true;
  const draw = () => {
    if (disposed || !dirty) return;
    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    const previousAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);

    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      try {
        context.draw();
      } finally {
        renderer.resetState();
      }
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      target.texture.generateMipmaps = true;
      renderer.render(nothing, camera);
    } finally {
      renderer.autoClear = previousAutoClear;
      renderer.setClearColor(clearColor, previousAlpha);
      renderer.setRenderTarget(previousTarget);
    }
    dirty = false;
  };

  return {
    texture: target.texture,
    step: (seconds) => {
      if (disposed || !(seconds > 0)) return;
      advance(seconds * FRAMES_PER_SECOND);
      dirty = true;
    },
    draw,
    // A clump falls in from the rim, starting at this bearing (x toward z).
    flare: (bearing = 0) => {
      if (disposed) return;
      play(flare).setRotation(0, 0, bearing - FLARE_START);
      dirty = true;
    },
    dispose: release,
  };
};
