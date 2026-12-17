// Ultra: the studio drawn by Obscura (lib/obscura), the project's WebGPU
// engine. Obscura knows nothing about the studio; every studio choice it
// needs is made here: what each object is, the light levels in physical
// units, the sky, which hand-tuned fakes give way because Obscura computes
// the real thing, and how objects with their own three.js shaders (the
// archive, dust, markers) reach the picture through the foreign layer.
//
// The engine is loaded with import() only when Ultra starts, so the other
// tiers never download it.
import { Color, MeshBasicMaterial, Vector3 } from "three";
import daylight from "../daylight";
import exposure from "../exposure";
import units from "../../obscura/units";

// Candela per unit of three.js intensity. The studio's lamps were set by eye
// for the WebGL tiers; these scales put them at real fixtures' output: the
// desk lamp near 50 cd (a 600 lm bulb), the gallery spots near 1000 cd.
const CANDELA = { point: 40, spot: 60 };
// Light sources drawn as surfaces (bulbs, shades, the softbox face) and
// screens, in nits per unit of their colour.
const SOURCE_NITS = 900;
const SCREEN_NITS = 180;
// Moonlight is a fraction of a lux; this moon is a bright one, kept faint
// beside the lamps as it is to the eye.
const MOON_LUX = 1.5;
const MOON = new Color(0x84b7ff);
// The lake panorama in nits per unit: a clear dusk sky by day; by night the
// water, the far shore lamps and the moon only.
const SKY = { day: 4000, night: 2, lamps: 2.6 };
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
// The air in the rooms: a thin haze the sun lights into shafts, as dust
// in a lived-in room does. Scattering per metre (0.02: a shaft reads
// against a shaded wall without veiling the room), Henyey-Greenstein
// anisotropy, march length and steps.
const HAZE = { scattering: 0.02, anisotropy: 0.6, reach: 30, steps: 24 };
// Dust motes: radius in metres (by their seed) and albedo.
const MOTE = { radius: [0.0012, 0.0026], albedo: 0.75 };
// Light for surfaces the sun and lamps do not reach, until the probes carry
// the bounced light.
const AMBIENT = { day: 25, night: 0.4 };
const SUN_ANGULAR_RADIUS = (0.27 * Math.PI) / 180;
// Layers the foreign layer's WebGL pass uses: the room's fixed batches write
// depth on one, foreign objects draw over it on the other.
const FOREIGN_LAYER = 1;
const ROOM_DEPTH_LAYER = 2;
// Chrisw's body as capsules for traced shadows: bone to bone, with a radius
// in metres. The head runs on past its joint, `beyond` metres along the
// neck.
const CAPSULES = [
  ["Pelvis", "Neck", 0.15],
  ["Neck", "Head", 0.1, [0.06, 0.16]],
  ...["L", "R"].flatMap((s) => [
    [`${s}_UpperArm`, `${s}_ForeArm`, 0.055],
    [`${s}_ForeArm`, `${s}_Hand`, 0.045],
    [`${s}_Thigh`, `${s}_Calf`, 0.08],
    [`${s}_Calf`, `${s}_Foot`, 0.06],
  ]),
];
// Probes a frame: on a real GPU the whole volume (40 x 8 x 36) is traced
// about every six frames.
const PROBES_PER_FRAME = 2048;
// Readback mode (headless checks): milliseconds between frames.
const READBACK_GAP_MS = 250;
// ...and the longest dt a read-back frame is given, in seconds.
const READBACK_MAX_DT = 1;

const elevation = Math.asin(daylight.sunDirection[1]);
const sunlight = units.sunIlluminance(elevation);
const moonColor = (() => {
  const c = [MOON.r, MOON.g, MOON.b];
  const y = units.luminance(c);
  return c.map((v) => v / y);
})();
const mix = (a, b, t) => a + (b - a) * t;

/**
 * `shafts`: the haze material Obscura replaces. `hooks`: `avatar()` (the
 * avatar's group, which casts its shadow even when the walking view hides
 * it), `displayReferred(on)` (switch the archive's shaders to write
 * display colour for the foreign layer), `onFailure(reason, error)`,
 * `lighting()` (the visitor's { indirect, compensation } from Help).
 */
export function createUltra({ renderer, scene, camera, host, layout, shared, shafts, dust, hooks = {} }) {
  let engine = null;
  let canvas = null;
  let active = false;
  let stopped = false;
  let lake = null;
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
  const capsuleData = new Float32Array(CAPSULES.length * 8);
  const dustCount = dust?.geometry.attributes.position.count ?? 0;
  const moteData = new Float32Array(dustCount * 8);
  const mote = new Vector3();
  const capsuleEnd = new Vector3();
  const along = new Vector3();
  let rig = null;
  const size = { width: 1, height: 1, pixelRatio: 1 };
  // Browser checks in a headless browser that cannot present a WebGPU
  // canvas read each frame back instead (window.__obscuraReadback).
  const readback = typeof window !== "undefined" && Boolean(window.__obscuraReadback);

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

  // Chrisw's bones, looked up once per avatar.
  const bones = () => {
    const avatar = hooks.avatar?.();
    if (!avatar) return null;
    if (rig?.avatar !== avatar) {
      const find = (name) => avatar.getObjectByName(name);
      const parts = CAPSULES.map(([a, b, radius, beyond]) => ({ a: find(a), b: find(b), radius, beyond }));
      rig = { avatar, parts: parts.every((part) => part.a && part.b) ? parts : null };
    }
    return rig.parts;
  };

  const studioBox = () => {
    const { x, z } = layout.studio.bounds;
    return { min: [x[0], 0, z[0]], max: [x[1], layout.studio.height, z[1]] };
  };

  const bridgeFor = (defaultBridge) => ({
    classify: (object) => (hidden(object) ? "hidden" : defaultBridge.classify(object)),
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
    sun() {
      const t = shared.uNight.value;
      const lux = Math.exp(mix(Math.log(sunlight.lux), Math.log(MOON_LUX), t));
      const color = sunlight.color.map((c, i) => mix(c, moonColor[i], t));
      return { direction: daylight.sunDirection, color, illuminance: lux, angularRadius: SUN_ANGULAR_RADIUS };
    },
    shadowBox: studioBox,
    // The probe volume fills the studio.
    giBox: studioBox,
    capsules() {
      const parts = bones();
      if (!parts) return null;
      parts.forEach(({ a, b, radius, beyond }, i) => {
        a.getWorldPosition(position);
        b.getWorldPosition(capsuleEnd);
        if (beyond) {
          along.copy(capsuleEnd).sub(position).normalize();
          position.copy(capsuleEnd).addScaledVector(along, beyond[0]);
          capsuleEnd.addScaledVector(along, beyond[1]);
        }
        capsuleData.set([position.x, position.y, position.z, radius, capsuleEnd.x, capsuleEnd.y, capsuleEnd.z, 0], i * 8);
      });
      return capsuleData;
    },
    sky: () => ({ panorama: lake?.material.uniforms.panorama.value ?? null, day: SKY.day, night: SKY.night, lamps: SKY.lamps, yaw: daylight.panoramaYaw }),
    haze: () => ({ ...studioBox(), ...HAZE }),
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
      exposure.compensatedEv100(exposure.heldEv100(metered, frameState.night ?? 0, HOLD_EV100), frameState.compensation),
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
    };
  };

  function show() {
    renderer.domElement.style.display = "none";
    const shown = readbackCanvas ?? canvas;
    shown.style.display = "block";
    shown.dataset.painted = "true";
    active = true;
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
    const obscura = await import("../../obscura/index.js");
    if (stopped) return;
    canvas = makeCanvas();
    if (readback) readbackCanvas = makeCanvas();
    scene.traverse((object) => {
      if (object.name === "Lake at the north windows") lake = object;
      if (object.isMesh && object.userData.studioStatic) object.layers.enable(ROOM_DEPTH_LAYER);
    });
    const hdr = typeof window.matchMedia === "function" && window.matchMedia("(dynamic-range: high)").matches;
    const created = await obscura.createObscura({ canvas, hdr, onError: (error) => fail("validation", error), gi: { probesPerFrame: PROBES_PER_FRAME } });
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
    show();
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
    get engine() {
      return engine;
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
          return capturing || readbackWanted || !readbackSettled;
        }
        const { settled } = engine.render(camera, { ...state(), dt, still });
        screenSettled = settled;
        return !settled;
      } catch (error) {
        fail("render", error);
        return false;
      }
    },
    resize(width, height, pixelRatio) {
      Object.assign(size, { width, height, pixelRatio });
      engine?.resize(width, height, pixelRatio);
    },
    // Read a frame back (for checks and screenshots).
    capture: () => (engine ? engine.capture(camera, state()) : Promise.resolve(null)),
    stop,
    dispose() {
      stop();
      roomDepth.dispose();
    },
  };
}
