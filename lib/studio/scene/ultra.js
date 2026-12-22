// Ultra: the studio drawn by Obscura (lib/obscura), the project's WebGPU
// engine. Obscura knows nothing about the studio; every studio choice it
// needs is made here: what each object is, the light levels in physical
// units, the sky, which hand-tuned fakes give way because Obscura computes
// the real thing, and how objects with their own three.js shaders (the
// archive, dust, markers) reach the picture through the foreign layer.
//
// The engine is loaded with import() only when Ultra starts, so the other
// tiers never download it.
import { ClampToEdgeWrapping, Color, MeshBasicMaterial, SRGBColorSpace, TextureLoader, Vector3 } from "three";
import { createBodyShadow } from "./bodyShadow";
import daylight from "../daylight";
import exposure from "../exposure";
import alpineRange from "./alpineRange.json";

// Candela per unit of three.js intensity. The studio's lamps were set by eye
// for the WebGL tiers; these scales put them at real fixtures' output: the
// desk lamp near 50 cd (a 600 lm bulb), the gallery spots near 1000 cd.
const CANDELA = { point: 40, spot: 60 };
// Light sources drawn as surfaces (bulbs, shades, the softbox face) and
// screens, in nits per unit of their colour.
const SOURCE_NITS = 900;
const SCREEN_NITS = 180;
// The world outside (lib/obscura/atmosphere.js works out its light from the
// sun's height alone): how much aerosol the air holds against clean mountain
// air, how much of the sky the clouds cover (0 to 1), the village's lamps in
// nits, and how far the studio's floor stands above the lake, in metres.
const OUTDOORS = { haze: 2.2, cover: 0.55, lamps: 120, eye: 12 };
// Where the sun stands, in radians: in the afternoon the room is lit for, and
// after dark, when it has set but the sky still holds the blue hour.
const SUN = { day: Math.asin(daylight.sunDirection[1]), night: (-6.5 * Math.PI) / 180 };
// How far a visitor can move it, in degrees: from deep dusk to a high noon.
export const SUN_RANGE = { lowest: -10, highest: 45 };
// How quickly the sun crosses from one to the other (per second), and the
// distance at which it has arrived: a sunset of a few seconds.
const SUN_PACE = 0.8;
const SUN_THERE = 0.0004;
// Exposure. Obscura meters the picture; as lib/studio/exposure.js has it,
// the eye adapts only partly (strength) around the level the room is held
// at, night is held back (nightBias), and the camera opens less after dark,
// so the lamps keep their pools. EV holds the starting exposure by day and
// by night, before the first reading; HOLD_EV100 is the EV100 the room is
// held at without adaptation: where the studio meters by day (about 15
// nits from the desk, EV100 6.9), as the other tiers hold the day room at
// their reference. Higher, and night could not open below the day.
const EV = { day: 7, night: 5.5 };
const HOLD_EV100 = 7;
// Of the other tiers' night bias, how much Ultra keeps. Here the lamps light
// the room for real, so it meters within a stop of the day's and needs
// little holding back to stay a night.
const NIGHT_HOLD = 0.3;
// The air in the rooms: scattering per metre (0.0009: a clean room with a
// little dust, whose beams show against a shaded wall and nowhere else),
// Henyey-Greenstein anisotropy, march length and steps.
const HAZE = { scattering: 0.0009, anisotropy: 0.6, reach: 30, steps: 24 };
// Dust motes: radius in metres (by their seed) and albedo.
const MOTE = { radius: [0.0004, 0.0011], albedo: 0.75 };
// Light for surfaces the sun and lamps do not reach, until the probes carry
// the bounced light.
const AMBIENT = { day: 25, night: 0.4 };
// Layers the foreign layer's WebGL pass uses: the room's fixed batches write
// depth on one, foreign objects draw over it on the other.
const FOREIGN_LAYER = 1;
const ROOM_DEPTH_LAYER = 2;
// Probes a frame: on a real GPU the whole volume (40 x 8 x 36) is traced
// about every six frames.
const PROBES_PER_FRAME = 2048;
// Paths a pixel gathers while the visitor stands still (the long exposure).
const FILM_SAMPLES = 384;
// How much of the eye's own adaptation to the lamps' colour the camera
// makes: short of all of it, so lamplight still reads as lamplight.
const WHITE_BALANCE = 0.9;
// How far the windows and the darkest corners are brought toward the middle
// of the picture, as an eye does on its own and a lens cannot.
const LOCAL_TONE = { highlights: 0.28, shadows: 0.1, middle: 0.18 };
// Readback mode (headless checks): milliseconds between frames.
const READBACK_GAP_MS = 250;
// ...and the longest dt a read-back frame is given, in seconds.
const READBACK_MAX_DT = 1;

// AgX, a film's curve: strong light rolls off toward white, where a clip
// would hold sunlit oak at full orange. The white balance is the meter's.
// contrast and saturation are the print made from it, set so the Hall's
// dark and middle tones fall where they do on High.
const CAMERA = { curve: "agx", adaptation: 0, contrast: 1.75, saturation: 0.92 };

const mix = (a, b, t) => a + (b - a) * t;

/**
 * `shafts`: the haze material Obscura replaces. `hooks`: `avatar()` (the
 * avatar's group, which casts its shadow even when the walking view hides
 * it), `displayReferred(on)` (switch the archive's shaders to write
 * display colour for the foreign layer), `onFailure(reason, error)`,
 * `lens()` (the hand camera's { focus, aperture } in metres, or null),
 * `lighting()` (the visitor's { indirect, compensation, sunHeight } from Help;
 * sunHeight in degrees, null for the studio's own afternoon).
 */
export function createUltra({ renderer, scene, camera, host, layout, shared, shafts, dust, hooks = {} }) {
  let engine = null;
  let canvas = null;
  let active = false;
  let portrait = false;
  let stopped = false;
  let lake = null;
  // The land outside, once its pictures are here, and where the sun is.
  let land = null;
  let sunAt = SUN.day;
  let readbackCanvas = null;
  let capturing = false;
  let readbackSettled = false;
  // A frame the studio asked for that has not been drawn yet.
  let readbackWanted = false;
  // Whether the last frame drawn on screen was a finished picture.
  let screenSettled = false;
  let readbackAt = 0;
  let readbackFrameAt = 0;
  const position = new Vector3();
  const target = new Vector3();
  const clearColor = new Color();
  const roomDepth = new MeshBasicMaterial({ colorWrite: false });
  const bodyShadow = createBodyShadow();
  const dustCount = dust?.geometry.attributes.position.count ?? 0;
  const moteData = new Float32Array(dustCount * 8);
  const mote = new Vector3();
  const size = { width: 1, height: 1, pixelRatio: 1 };
  // Browser checks in a headless browser that cannot present a WebGPU
  // canvas read each frame back instead (window.__obscuraReadback).
  // An object there sets a budget a software GPU can meet: { probesPerFrame,
  // filmSamples }.
  const readback = typeof window !== "undefined" && Boolean(window.__obscuraReadback);
  const budget = readback && typeof window.__obscuraReadback === "object" ? window.__obscuraReadback : {};

  const fail = (reason, error) => {
    if (stopped) return;
    stop();
    hooks.onFailure?.(reason, error);
  };

  const hidden = (object) => {
    if (object === lake) return true;
    // Drawn by Obscura as lit particles.
    if (dust && object === dust) return true;
    if (object.name === "Chrisw foot contact") return true;
    return Boolean(shafts) && object.material === shafts;
  };

  const solid = (object) => [object.material].flat().every((material) => !material.transparent);

  // The hour: the visitor's or the studio's by day, the blue hour after dark.
  const sunTarget = () => {
    const chosen = hooks.lighting?.()?.sunHeight;
    const day = Number.isFinite(chosen) ? (chosen * Math.PI) / 180 : SUN.day;
    return mix(day, Math.min(day, SUN.night), shared.uNight.value);
  };
  // Moves the sun toward it; returns whether it is still on its way.
  const moveSun = (dt, still) => {
    const goal = sunTarget();
    sunAt = still || Math.abs(goal - sunAt) < SUN_THERE ? goal : sunAt + (goal - sunAt) * (1 - Math.exp(-dt * SUN_PACE));
    return sunAt !== goal;
  };

  const studioBox = () => {
    const { x, z } = layout.studio.bounds;
    return { min: [x[0], 0, z[0]], max: [x[1], layout.studio.height, z[1]] };
  };

  const bridgeFor = (defaultBridge) => ({
    classify(object) {
      if (hidden(object)) return "hidden";
      const kind = defaultBridge.classify(object);
      // Whatever Obscura draws solid stands in front of the foreign layer.
      if (kind === "native" && solid(object)) object.layers.enable(ROOM_DEPTH_LAYER);
      return kind;
    },
    isStatic: (object) => object.userData.studioStatic === true,
    castsWhenHidden: (object) => object === hooks.avatar?.(),
    emissive: (material) => (material.userData?.source ? SOURCE_NITS : SCREEN_NITS),
    light(light) {
      const spot = light.isSpotLight;
      const candela = light.intensity * (spot ? CANDELA.spot : CANDELA.point);
      if (!(candela > 0)) return null;
      light.getWorldPosition(position);
      let direction = [0, -1, 0];
      let cosOuter = -1;
      let cosInner = -1;
      if (spot) {
        light.target.getWorldPosition(target).sub(position).normalize();
        direction = [target.x, target.y, target.z];
        cosOuter = Math.cos(light.angle);
        cosInner = Math.cos(light.angle * (1 - light.penumbra));
      }
      return {
        position: [position.x, position.y, position.z],
        range: light.distance,
        color: [light.color.r * candela, light.color.g * candela, light.color.b * candela],
        radius: light.userData.ultraRadius ?? (spot ? 0.06 : 0.03),
        direction,
        cosOuter,
        cosInner,
        decay: light.decay,
        kind: spot ? 1 : 0,
      };
    },
    outdoors: () => ({
      sun: { bearing: [daylight.sunDirection[0], daylight.sunDirection[2]], height: sunAt },
      ground: land.ground,
      relief: land.relief,
      range: alpineRange,
      ...OUTDOORS,
    }),
    camera: () => CAMERA,
    shadowBox: studioBox,
    // The probe volume fills the studio.
    giBox: studioBox,
    capsules: () => bodyShadow.sample(hooks.avatar?.()),
    haze: () => ({ ...studioBox(), ...HAZE }),
    whiteBalance: () => WHITE_BALANCE,
    // A display with headroom shows more of the window for itself.
    localTone: ({ headroom }) => ({ ...LOCAL_TONE, highlights: LOCAL_TONE.highlights / (1 + 0.5 * Math.log2(headroom)) }),
    // The dust drifts as the WebGL tiers' shader moves it (architecture.js).
    particles() {
      if (!dust?.visible || !dustCount) return null;
      const positions = dust.geometry.attributes.position;
      const seeds = dust.geometry.attributes.aSeed;
      const time = shared.uTime.value;
      for (let i = 0; i < dustCount; i += 1) {
        const seed = seeds.getX(i);
        const t = time * (0.05 + seed * 0.07) + seed * 40;
        mote.set(positions.getX(i) + Math.sin(t * 1.3) * 0.12, positions.getY(i) + Math.sin(t) * 0.1, positions.getZ(i) + Math.cos(t * 0.9) * 0.12);
        mote.applyMatrix4(dust.matrixWorld);
        const radius = mix(MOTE.radius[0], MOTE.radius[1], seed);
        moteData.set([mote.x, mote.y, mote.z, radius, MOTE.albedo, MOTE.albedo, MOTE.albedo, 0.25 + 0.75 * seed], i * 8);
      }
      return moteData;
    },
    // The metered EV100, made the studio's (lib/studio/exposure.js), then
    // the visitor's exposure from Help.
    exposure: (metered, frameState) =>
      exposure.compensatedEv100(exposure.heldEv100(metered, (frameState.night ?? 0) * NIGHT_HOLD, HOLD_EV100), frameState.compensation),
  });

  // The foreign layer: the room's fixed batches to depth, then the foreign
  // objects over them, display-referred, on the (hidden) WebGL canvas.
  const drawForeign = (objects, view) => {
    objects.forEach((object) => object.layers.enable(FOREIGN_LAYER));
    const mask = view.layers.mask;
    const background = scene.background;
    const autoClear = renderer.autoClear;
    const toneMappingExposure = renderer.toneMappingExposure;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    hooks.displayReferred?.(true);
    try {
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, true);
      scene.background = null;
      renderer.toneMappingExposure = exposure.fixedExposure(shared.uNight.value);
      view.layers.set(ROOM_DEPTH_LAYER);
      scene.overrideMaterial = roomDepth;
      renderer.render(scene, view);
      scene.overrideMaterial = null;
      view.layers.set(FOREIGN_LAYER);
      renderer.render(scene, view);
    } finally {
      scene.overrideMaterial = null;
      view.layers.mask = mask;
      scene.background = background;
      renderer.autoClear = autoClear;
      renderer.toneMappingExposure = toneMappingExposure;
      renderer.setClearColor(clearColor, clearAlpha);
      hooks.displayReferred?.(false);
    }
    return { source: renderer.domElement, gain: 1 };
  };

  const state = () => {
    const night = shared.uNight.value;
    const { indirect = true, compensation = 0 } = hooks.lighting?.() ?? {};
    const lens = hooks.lens?.() ?? null;
    return {
      time: shared.uTime.value,
      night,
      // Where the meter starts, before its first reading.
      ev: mix(EV.day, EV.night, night),
      metered: true,
      ambient: Math.exp(mix(Math.log(AMBIENT.day), Math.log(AMBIENT.night), night)),
      // Help's Diffuse lighting and Exposure, as on the other tiers.
      indirect,
      compensation,
      // The hand camera's aperture and focus, or null.
      lens,
    };
  };

  // The portrait lens, gaze and cloth shaders live in the High pass.
  // Keep the device and probes warm, but present only one canvas. The
  // visitor can already be in the portrait when startup finishes.
  function present() {
    if (!active) return;
    renderer.domElement.style.display = portrait ? "block" : "none";
    const shown = readbackCanvas ?? canvas;
    shown.style.display = portrait ? "none" : "block";
    shown.dataset.painted = "true";
  }

  function stop() {
    stopped = true;
    active = false;
    renderer.domElement.style.display = "block";
    [canvas, readbackCanvas].forEach((element) => {
      if (element?.parentNode === host) host.removeChild(element);
    });
    engine?.dispose();
    engine = null;
  }

  const makeCanvas = () => {
    const element = document.createElement("canvas");
    element.setAttribute("aria-hidden", "true");
    Object.assign(element.style, { display: "none", width: "100%", height: "100%" });
    element.dataset.engine = "obscura";
    host.appendChild(element);
    return element;
  };

  async function start() {
    const loader = new TextureLoader();
    const picture = async (name, colour) => {
      const texture = await loader.loadAsync(`/materials/studio/${name}.webp`);
      Object.assign(texture, { flipY: false, generateMipmaps: false, wrapS: ClampToEdgeWrapping, name });
      if (colour) texture.colorSpace = SRGBColorSpace;
      return texture;
    };
    const [obscura, ground, relief] = await Promise.all([
      import("../../obscura/index.js"), picture("alpine-ground", true), picture("alpine-relief", false),
    ]);
    land = { ground, relief };
    sunAt = sunTarget();
    if (stopped) return;
    canvas = makeCanvas();
    if (readback) readbackCanvas = makeCanvas();
    scene.traverse((object) => {
      if (object.name === "Lake at the north windows") lake = object;
    });
    const hdr = typeof window.matchMedia === "function" && window.matchMedia("(dynamic-range: high)").matches;
    const created = await obscura.createObscura({
      canvas, hdr, onError: (error) => fail("validation", error),
      gi: { probesPerFrame: budget.probesPerFrame ?? PROBES_PER_FRAME },
      gather: true,
      outdoors: true,
      film: readback ? { samples: budget.filmSamples ?? 4, stride: 1 } : { samples: FILM_SAMPLES },
    });
    if (stopped) {
      created.dispose();
      return;
    }
    engine = created;
    engine.lost.then((reason) => {
      if (reason) fail("lost", new Error(reason));
    });
    engine.setScene(scene, bridgeFor(obscura.defaultBridge));
    engine.setForeign(drawForeign);
    engine.resize(size.width, size.height, size.pixelRatio);
    // The first frame is drawn offscreen inside a validation scope, so a
    // scene the engine cannot draw fails the start, not a later frame.
    const first = await obscura.validated(engine.device, () => engine.capture(camera, state()));
    if (stopped) return;
    if (readbackCanvas) paint(first);
    active = true;
    present();
  }

  function paint(image) {
    readbackCanvas.width = image.width;
    readbackCanvas.height = image.height;
    readbackCanvas.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  }

  return {
    start,
    get active() {
      return active;
    },
    setPortrait(value) {
      if (value === portrait) return;
      portrait = value;
      present();
    },
    get presenting() {
      return active && !portrait;
    },
    get engine() {
      return engine;
    },
    // Where the sun is headed, in degrees: the visitor's hour or the studio's,
    // and whether it has been sent down for the night.
    get sun() {
      const chosen = hooks.lighting?.()?.sunHeight;
      return {
        height: Number.isFinite(chosen) ? chosen : (SUN.day * 180) / Math.PI,
        moved: Number.isFinite(chosen),
        night: shared.uNight.value > 0.5,
        ...SUN_RANGE,
      };
    },
    // Whether the last frame drawn was a finished picture: the probes have
    // settled since the light last changed, the exposure is on its target
    // and TAA has its history. A still room draws no more frames after it.
    get settled() {
      return Boolean(engine) && (readback ? !capturing && !readbackWanted && readbackSettled : screenSettled);
    },
    // Draw a frame. `wanted` is false when the studio calls only because the
    // last call said the picture was converging. Returns true while the
    // picture is still converging and wants another frame even in a still
    // room.
    render(dt, still, wanted = true) {
      if (!active || !engine) return false;
      const setting = moveSun(dt, still);
      try {
        if (readback) {
          // A software GPU takes seconds a frame: leave the page's own
          // compositing a gap between frames. A frame asked for while one
          // is in flight, or inside the gap, is kept and drawn next.
          if (wanted) readbackWanted = true;
          if (!capturing && performance.now() >= readbackAt && (readbackWanted || !readbackSettled)) {
            readbackWanted = false;
            capturing = true;
            // The engine's dt is the time since its own last frame (the eye
            // adapts by it), seconds apart here, not the page loop's.
            const now = performance.now();
            const frameDt = readbackFrameAt ? Math.min((now - readbackFrameAt) / 1000, READBACK_MAX_DT) : dt;
            readbackFrameAt = now;
            engine.capture(camera, { ...state(), dt: frameDt, still })
              .then((image) => {
                readbackSettled = image.settled;
                if (active) paint(image);
              })
              .catch((error) => fail("render", error))
              .finally(() => {
                capturing = false;
                readbackAt = performance.now() + READBACK_GAP_MS;
              });
          }
          // Keep the loop awake while a frame is in flight, waiting or
          // converging.
          return setting || capturing || readbackWanted || !readbackSettled;
        }
        const { settled } = engine.render(camera, { ...state(), dt, still });
        screenSettled = settled;
        return setting || !settled;
      } catch (error) {
        fail("render", error);
        return false;
      }
    },
    resize(width, height, pixelRatio) {
      Object.assign(size, { width, height, pixelRatio });
      engine?.resize(width, height, pixelRatio);
    },
    // Whether the long exposure is open: its frames take as long as they do.
    get filming() {
      return active && Boolean(engine?.lastFrame?.film?.open);
    },
    // The picture as it stands, a PNG blob.
    async photograph() {
      const image = await engine.capture(camera, { ...state(), dt: 0 });
      const element = document.createElement("canvas");
      element.width = image.width;
      element.height = image.height;
      element.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
      return new Promise((resolve, reject) => element.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture."))), "image/png"));
    },
    // Read a frame back (for checks and screenshots).
    // `view`: another camera; `sunHeight`: the sun there at once, in degrees;
    // and any state to override.
    capture({ view = camera, sunHeight, ...overrides } = {}) {
      if (!engine) return Promise.resolve(null);
      if (Number.isFinite(sunHeight)) sunAt = (sunHeight * Math.PI) / 180;
      return engine.capture(view, { ...state(), ...overrides });
    },
    stop,
    dispose() {
      stop();
      land?.ground.dispose();
      land?.relief.dispose();
      roomDepth.dispose();
    },
  };
}
