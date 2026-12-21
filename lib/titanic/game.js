// The boat deck, walked in the first person and drawn by Obscura
// (lib/obscura), vanta's own WebGPU engine. Everything the engine needs to
// know about this scene is answered here: what is static, the lamps in
// candela, the sky (lib/titanic/sky.js), the probe volume over the deck and
// how the eye adapts. Where WebGPU is missing, a plainer WebGL picture of
// the same scene stands in.
//
//   const game = await createBoatDeck({ host, onStatus });
//   game.start(); game.dispose();
import { ACESFilmicToneMapping, AnimationMixer, BufferAttribute, Color, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SphereGeometry, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import photometry from "./photometry";
import walking from "./walk";
import skyShader from "./sky";
import { loadShip } from "./ship";
import bandLib from "./band";
import soundLib from "./sound";
import headsLib from "./heads";

const { CAMERA_WHITE_KELVIN, EXPOSURE, heldEv100 } = photometry;
const { nearestOpen, walk } = walking;
const { buildSky } = skyShader;
const { BAND, SCENE, giveProgress, hymnShot, inReach, loadBand, reactionShot } = bandLib;
const { WALK_KEYS, bandPan, createMixer } = soundLib;
const { CORNEA, HEADS, corneas, headTriangles } = headsLib;

// Where the band is heard from: the middle of the six.
const BAND_AT = [0, 2].map((axis) => BAND.reduce((sum, seat) => sum + seat.position[axis], 0) / BAND.length);

// Ogg Vorbis where the browser decodes it, AAC elsewhere.
const soundExtension = () => (typeof document !== "undefined" && document.createElement("audio").canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "m4a");

// The letter, as A Name in October gives it (games/folio/game/main.gd).
export const LETTER = "John,\n\nOn the eighth of October, Mary will have\na daughter. Johnann Law Hume Costin.\n\nLook at the first four letters. Every time\nshe signs her name, she\u2019ll write yours.\n\nWe built a room at our lab that rings\nwith five notes. We left the sixth for you.\n\nPlay it for her. We\u2019ll carry it home.\n\nThe night shift at Vers3Dynamics";

// Switch the whole band, or one musician, to a clip, crossfading.
function setClip(musician, name, fade = 0.6) {
  const next = musician.actions[name];
  if (!next || musician.clip === name) return;
  const previous = musician.clip ? musician.actions[musician.clip] : musician.actions.play;
  next.reset();
  next.timeScale = musician.speed;
  next.play();
  if (previous && previous !== next) previous.crossFadeTo(next, fade, false);
  musician.clip = name;
}

// Where John's face is: his head bone, a little forward of it.
function faceOf(musician, into) {
  musician.head ??= (() => {
    let found = null;
    musician.root.traverse((object) => {
      if (!found && object.isBone && object.name === "head") found = object;
    });
    return found ?? false;
  })();
  if (!musician.head) return null;
  musician.head.getWorldPosition(into);
  return [into.x, into.y, into.z];
}

// The musicians, from A Name in October's own Blender rigs.
const castUrl = (role) => `/titanic/cast/${role}.glb`;

// The band, seated and playing. A musician that will not load is left out;
// if none will, the deck is drawn without them.
async function seatBand(scene) {
  const loader = new GLTFLoader();
  try {
    const { musicians } = await loadBand({
      load: (role) => loader.loadAsync(castUrl(role)),
      mixerFor: (root, clips) => {
        const mixer = new AnimationMixer(root);
        return { mixer, actions: Object.fromEntries(clips.map((clip) => [clip.name, mixer.clipAction(clip)])) };
      },
    });
    const group = new Group();
    group.name = "The band";
    for (const musician of musicians) {
      group.add(musician.root);
      const play = musician.actions.play;
      if (play) {
        play.timeScale = musician.speed;
        play.play();
        play.time = musician.phase * play.getClip().duration;
      }
    }
    scene.add(group);
    await giveFaces(musicians, loader);
    return musicians;
  } catch {
    return [];
  }
}

// The faces made from the user's four original faces (lib/titanic/heads.js):
// the rig's own head and eyes are dropped and the new head hangs on the
// head bone. A head that will not load leaves the rig's own.
// A clear cap over each painted eye, where the head's extras put the eyes
// (scripts/trimHead.js): the lamps catch in it.
function giveEyes(face) {
  let head = null;
  face.traverse((o) => { if (!head && Array.isArray(o.userData?.eyes)) head = o; });
  if (!head) return;
  const material = new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: CORNEA.opacity, roughness: CORNEA.roughness, metalness: 0, depthWrite: false });
  for (const cap of corneas(head.userData.eyes)) {
    // A cap about +Y, turned to face -Z, out of the face.
    const geometry = new SphereGeometry(cap.radius, 24, 6, 0, Math.PI * 2, 0, cap.aperture).rotateX(-Math.PI / 2);
    const cornea = new Mesh(geometry, material);
    cornea.name = "cornea";
    cornea.position.fromArray(cap.centre);
    cornea.castShadow = false;
    head.add(cornea);
  }
}

async function giveFaces(musicians, loader) {
  await Promise.allSettled(
    musicians
      .filter((musician) => HEADS[musician.role])
      .map(async (musician) => {
        const gltf = await loader.loadAsync(HEADS[musician.role].url);
        let body = null;
        musician.root.traverse((object) => {
          if (!body && object.isSkinnedMesh) body = object;
        });
        const bones = body?.skeleton.bones ?? [];
        const head = bones.findIndex((bone) => bone.name === "head");
        if (!body || head < 0 || !body.geometry.index) return;
        const eyes = bones.findIndex((bone) => bone.name === "eyes");
        const geometry = body.geometry;
        const kept = headTriangles(geometry.index.array, geometry.attributes.skinIndex.array, geometry.attributes.skinWeight.array, [head, eyes].filter((i) => i >= 0));
        geometry.setIndex(new BufferAttribute(kept, 1));
        gltf.scene.name = `${musician.role} face`;
        bones[head].add(gltf.scene);
        giveEyes(gltf.scene);
        musician.face = gltf.scene;
      }),
  );
}

const EYE = 1.63;
const SPEED = { walk: 1.35, run: 3.1 };
const LOOK = { mouse: 0.0022, touch: 0.0042, keys: 1.6 };
// Where the walk begins: the port side abreast the second funnel, facing
// forward along the boats.
const START = { x: 2.3, z: -58, yaw: 0, pitch: 0.02 };
// The probe volume: the boat deck and the air above it, rail to rail.
const GI_BOX = { min: [-0.6, -0.45, -152.5], max: [28.6, 7.4, 0.6] };
// Probes a frame on a real GPU; a phone does fewer. Headless checks on a
// software GPU draw a frame every few seconds, so each frame updates twice
// as many.
const PROBES_PER_FRAME = { desktop: 2048, phone: 768, readback: 4096 };
// Seconds between frames when frames are read back (headless checks).
const READBACK_GAP_MS = 200;
// Lamps the WebGL picture shades at once: the nearest ones.
const WEBGL_LAMPS = 10;

const CAMERA = { kelvin: CAMERA_WHITE_KELVIN, adaptation: 1, curve: "agx", grain: true, mesopic: 0.6 };
// Smoke from the three working funnels (the fourth only ventilated), at
// their tops in the set. At 22.5 knots in a calm, the air meets the ship
// at 11.6 m/s from dead ahead, so the smoke streams aft, rising slowly as
// it cools: coal smoke, mostly soot, so it absorbs more than it scatters.
const SMOKE = {
  plumes: [
    [14, 21.8, -132, 3.2],
    [14, 21.8, -98, 3.2],
    [14, 21.8, -62, 3.2],
  ],
  drift: (() => {
    const d = [0, 0.14, 1];
    const l = Math.hypot(...d);
    return d.map((c) => c / l);
  })(),
  // The plume's radius grows by this many metres per metre downwind.
  widening: 0.07,
  // Extinction across a fresh plume (per metre): about two optical depths
  // across its 6.4 m.
  extinction: 0.32,
  albedo: 0.25,
  decay: 420,
  anisotropy: 0.55,
  // A moonless night's starlight and airglow, about 0.002 lux.
  skyLux: 0.002,
  steps: 40,
  draws: 4,
  min: [-40, 14, -140],
  max: [68, 95, 460],
};
// Clear maritime air (some 40 km visibility): what lamps light in it.
const AIR_SCATTERING = 1e-4;
// The eye that looks: CIE glare of a 30-year-old with brown eyes, outside
// the central 0.2 degrees, of the light brighter than the display's white
// (lib/obscura/glare.js).
const EYE_GLARE = { age: 30, pigmentation: 0.5, keep: 0.2, threshold: 1 };

const isPhone = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

async function webgpuAvailable() {
  if (typeof navigator === "undefined" || !navigator.gpu) return false;
  try {
    return Boolean(await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }));
  } catch {
    return false;
  }
}

// `backlit`: whether the camera is on a face against lamps (the close-up).
function bridgeFor(defaultBridge, { backlit = () => false } = {}) {
  return {
    classify: (object) => (object.isLight ? "group" : defaultBridge.classify(object)),
    isStatic: (object) => object.userData.titanicStatic === true,
    emissive: (material) => material.userData?.nits ?? 0,
    light(light) {
      if (!light.isPointLight || !light.visible) return null;
      const candela = light.userData.candela;
      return {
        position: [light.position.x, light.position.y, light.position.z],
        range: light.distance,
        color: candela,
        radius: light.userData.radius ?? 0.035,
        direction: [0, -1, 0],
        cosOuter: -1,
        cosInner: -1,
        decay: 2,
        kind: 0,
      };
    },
    // No sun and no moon: the night sky reaches the deck through the probes.
    sun: () => ({ direction: [0, 1, 0], color: [1, 1, 1], illuminance: 0, angularRadius: 0.0047 }),
    shadowBox: () => ({ min: [0, -1, -152], max: [28, 8, 0] }),
    giBox: () => GI_BOX,
    sky: () => ({ panorama: null, day: 0, night: 1, lamps: 0, yaw: 0 }),
    exposure: (metered, state, reading) => heldEv100(metered, reading?.highlight ?? null, { backlit: backlit() }),
    // A camera on the deck that night: white balance set for tungsten,
    // 3200 K, which leaves the 2400 K lamps amber, as carbon lamps
    // photograph; AgX; colour fading into the dark beyond the lamps; the
    // grain of a camera at its highest gain.
    camera: () => CAMERA,
    haze: () => ({ min: [0, 0, 0], max: [0, 0, 0], scattering: 0, reach: 1500, steps: 1, smoke: SMOKE, air: AIR_SCATTERING }),
    glare: () => EYE_GLARE,
  };
}

export async function createBoatDeck({ host, onStatus = () => {}, onStory = () => {}, shipUrl = "/titanic/olympic.glb", deckUrl = "/titanic/deck.json", forceWebgl = false } = {}) {
  const phone = isPhone();
  const readback = typeof window !== "undefined" && Boolean(window.__obscuraReadback);
  onStatus({ phase: "loading", progress: 0 });
  const loaded = await loadShip({ shipUrl, deckUrl, textureSize: phone ? 256 : 512, onProgress: (progress) => onStatus({ phase: "loading", progress }) });
  const scene = new Scene();
  scene.add(loaded.ship);
  const musicians = await seatBand(scene);
  const john = musicians.find((musician) => musician.role === "violin_scarf") ?? null;
  const faceAt = new Vector3();
  const stillShots = () => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  // The story on the deck: walking (with the letter to give), the letter,
  // the quiet beat, the hymn, and the end.
  const story = { phase: "walk", give: 0, near: false, time: 0, touchGive: false };
  const mixer = createMixer({
    keys: WALK_KEYS,
    makeContext: () => new (window.AudioContext || window.webkitAudioContext)(),
    load: async (key) => {
      const response = await fetch(`/titanic/sound/${key}.${soundExtension()}`);
      if (!response.ok) throw new Error(`${key}: ${response.status}`);
      return response.arrayBuffer();
    },
  });
  mixer.enter("walk");
  const tell = () => onStory({ phase: story.phase, give: story.give, near: story.near, hasBand: Boolean(john) });
  const enter = (phase) => {
    story.phase = phase;
    story.time = 0;
    mixer.enter(phase);
    if (phase === "letter") musicians.forEach((musician) => setClip(musician, "idle"));
    if (phase === "hymn") musicians.forEach((musician) => setClip(musician, "play", 1.2));
    if (phase === "walk" || phase === "end") {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
      camera.rotation.order = "YXZ";
    }
    tell();
  };
  const baseFov = phone ? 70 : 60;
  const camera = new PerspectiveCamera(baseFov, 1, 0.05, 5000);
  camera.rotation.order = "YXZ";

  const state = { ...START, time: 0, keys: new Set(), move: [0, 0], look: [0, 0], running: false };
  const startAt = nearestOpen(loaded.walkGrid, [START.x, START.z]) ?? [START.x, START.z];
  [state.x, state.z] = startAt;

  let engine = null;
  let webgl = null;
  let canvas = null;
  let readbackCanvas = null;
  let mode = "webgl";
  let lastStats = null;
  const frameTimes = [];
  // Frames drawn since the start (in readback, frames read back).
  let drawn = 0;

  const sizeOf = () => ({ width: host.clientWidth || 1, height: host.clientHeight || 1 });
  const pixelRatio = () => (readback ? 1 : Math.min(window.devicePixelRatio || 1, phone ? 0.75 : 1.25));

  const makeCanvas = () => {
    const element = document.createElement("canvas");
    Object.assign(element.style, { width: "100%", height: "100%", display: "block" });
    element.setAttribute("aria-label", "The boat deck at night, seen in the first person");
    element.setAttribute("role", "img");
    host.appendChild(element);
    return element;
  };

  if (!forceWebgl && (await webgpuAvailable())) {
    try {
      onStatus({ phase: "engine" });
      const obscura = await import("../obscura/index.js");
      canvas = makeCanvas();
      if (readback) readbackCanvas = makeCanvas();
      if (readbackCanvas) canvas.style.display = "none";
      const hdr = typeof window.matchMedia === "function" && window.matchMedia("(dynamic-range: high)").matches;
      engine = await obscura.createObscura({
        canvas,
        hdr,
        sky: buildSky(),
        gi: { probesPerFrame: readback ? PROBES_PER_FRAME.readback : phone ? PROBES_PER_FRAME.phone : PROBES_PER_FRAME.desktop },
        onError: (error) => onStatus({ phase: "error", message: String(error?.message ?? error) }),
      });
      engine.setScene(scene, bridgeFor(obscura.defaultBridge, { backlit: () => story.phase === "quiet" }));
      mode = "obscura";
    } catch (error) {
      engine?.dispose();
      engine = null;
      canvas?.remove();
      readbackCanvas?.remove();
      canvas = null;
      readbackCanvas = null;
      onStatus({ phase: "fallback", message: String(error?.message ?? error) });
    }
  }

  if (!engine) {
    canvas = makeCanvas();
    webgl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    webgl.toneMapping = ACESFilmicToneMapping;
    webgl.toneMappingExposure = 1;
    scene.background = new Color(0x010204);
    scene.add(new HemisphereLight(0x1a2233, 0x020304, 0.05));
    mode = "webgl";
  }

  const resize = () => {
    const { width, height } = sizeOf();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (engine) engine.resize(width, height, pixelRatio());
    if (webgl) {
      webgl.setPixelRatio(pixelRatio());
      webgl.setSize(width, height, false);
    }
  };
  resize();

  // The WebGL picture keeps only the nearest lamps lit.
  const shadeNearestLamps = () => {
    const ranked = loaded.lamps
      .map((lamp) => ({ lamp, d: (lamp.position.x - state.x) ** 2 + (lamp.position.z - state.z) ** 2 }))
      .sort((a, b) => a.d - b.d);
    ranked.forEach(({ lamp }, index) => {
      lamp.visible = index < WEBGL_LAMPS;
      lamp.intensity = index < WEBGL_LAMPS ? 16 : 0;
    });
  };

  const placeCamera = (dt) => {
    const speed = state.running ? SPEED.run : SPEED.walk;
    const keys = state.keys;
    const forward = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + state.move[1];
    const strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + state.move[0];
    const turn = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
    state.yaw -= turn * LOOK.keys * dt;
    const length = Math.hypot(forward, strafe);
    let moving = false;
    if (length > 0.01) {
      const k = (speed * dt) / Math.max(1, length);
      const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
      const dx = (-sin * forward + cos * strafe) * k;
      const dz = (-cos * forward - sin * strafe) * k;
      [state.x, state.z] = walk(loaded.walkGrid, [state.x, state.z], [dx, dz]);
      state.stride = (state.stride ?? 0) + Math.hypot(dx, dz);
      moving = true;
    }
    // A step's rise and fall, small.
    const bob = moving ? Math.sin(state.stride * Math.PI / 0.75) * 0.012 : 0;
    camera.position.set(state.x, EYE + bob, state.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
    camera.updateMatrixWorld(true);
  };

  let running = false;
  let frame = 0;
  let last = 0;
  let capturing = false;
  let readbackAt = 0;
  let settled = false;

  const paint = (image) => {
    readbackCanvas.width = image.width;
    readbackCanvas.height = image.height;
    readbackCanvas.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  };

  const tick = (now) => {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
    last = now;
    state.time += dt;
    for (const musician of musicians) musician.mixer.update(dt);
    if (!story.held) story.time += dt;
    if (story.phase === "walk" || story.phase === "end") {
      placeCamera(dt);
      if (story.phase === "walk" && john) {
        const near = inReach([state.x, state.z]);
        const held = state.keys.has("KeyE") || state.keys.has("Enter") || story.touchGive;
        const give = giveProgress(story.give, { held, near, dt });
        const changed = near !== story.near || Math.abs(give - story.give) > 1e-4;
        story.near = near;
        story.give = give;
        if (give >= 1) {
          story.give = 0;
          enter("letter");
        } else if (changed) tell();
      }
    } else if (story.phase === "quiet" || story.phase === "hymn") {
      const face = john ? faceOf(john, faceAt) : null;
      const shot = story.phase === "quiet" ? reactionShot(story.time, face ? { face } : {}) : hymnShot(story.time, { still: stillShots() });
      camera.position.set(...shot.position);
      camera.lookAt(...shot.target);
      if (camera.fov !== shot.fov) {
        camera.fov = shot.fov;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld(true);
      if (story.phase === "quiet" && story.time >= SCENE.quiet) enter("hymn");
      else if (story.phase === "hymn" && story.time >= SCENE.hymn) {
        // Back on deck where the walk left off, facing the band.
        enter("end");
      }
    }
    mixer.update(dt, {
      time: story.time,
      bandDistance: Math.hypot(state.x - BAND_AT[0], state.z - BAND_AT[1]),
      pan: bandPan(state.yaw, [state.x, state.z], BAND_AT),
    });
    const frameState = { dt, time: state.time, night: 1, ev: EXPOSURE.start, metered: true, ambient: 0.002, indirect: true, still: false };
    if (engine) {
      if (readback) {
        if (!capturing && performance.now() >= readbackAt) {
          capturing = true;
          const began = performance.now();
          engine.capture(camera, { ...frameState, dt: 0.25 })
            .then((image) => {
              frameTimes.push(performance.now() - began);
              drawn += 1;
              settled = image.settled;
              paint(image);
            })
            .catch((error) => onStatus({ phase: "error", message: String(error?.message ?? error) }))
            .finally(() => {
              capturing = false;
              readbackAt = performance.now() + READBACK_GAP_MS;
            });
        }
      } else {
        const began = performance.now();
        const result = engine.render(camera, frameState);
        settled = result.settled;
        frameTimes.push(performance.now() - began);
        drawn += 1;
      }
      if (frame % 30 === 0) lastStats = engine.stats();
    } else {
      shadeNearestLamps();
      // Exposure for the WebGL picture: fixed for a lamp-lit deck.
      webgl.toneMappingExposure = 1.6;
      const began = performance.now();
      webgl.render(scene, camera);
      frameTimes.push(performance.now() - began);
      drawn += 1;
    }
    if (frameTimes.length > 240) frameTimes.splice(0, frameTimes.length - 240);
  };

  const api = {
    mode,
    walkGrid: loaded.walkGrid,
    band: musicians.map((musician) => musician.role),
    get story() {
      return { phase: story.phase, give: story.give, near: story.near, time: story.time };
    },
    // From the letter to the quiet beat; from the end back to walking.
    proceed() {
      if (story.phase === "letter") enter("quiet");
      else if (story.phase === "end") enter("walk");
    },
    // Sound starts on the player's first key or touch (browsers require one).
    listen: () => mixer.listen(),
    mute: (value) => mixer.mute(value),
    get muted() {
      return mixer.muted;
    },
    get sound() {
      return mixer.listening ? mixer.playing() : null;
    },
    get audio() {
      return mixer.state;
    },
    // Touch: hold the on-screen button to give the letter.
    holdGive(held) {
      story.touchGive = Boolean(held);
    },
    // For checks: jump to a phase of the story, and with `hold` keep its
    // clock there (a software GPU draws a frame every few seconds).
    skipTo(phase, time = 0, { hold = false } = {}) {
      enter(phase);
      story.time = time;
      story.held = hold;
      settled = false;
    },
    get state() {
      return { x: state.x, z: state.z, yaw: state.yaw, pitch: state.pitch, time: state.time };
    },
    get settled() {
      return settled;
    },
    start() {
      if (running) return;
      running = true;
      mixer.play();
      last = 0;
      frame = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      mixer.pause();
      cancelAnimationFrame(frame);
    },
    resize,
    keyDown(code) {
      state.keys.add(code);
      if (code === "ShiftLeft" || code === "ShiftRight") state.running = true;
    },
    keyUp(code) {
      state.keys.delete(code);
      if (code === "ShiftLeft" || code === "ShiftRight") state.running = false;
    },
    look(dx, dy, kind = "mouse") {
      const k = LOOK[kind] ?? LOOK.mouse;
      state.yaw -= dx * k;
      state.pitch = Math.max(-1.2, Math.min(1.25, state.pitch - dy * k));
    },
    // A stick in the unit disc: x to starboard of the view, y forward.
    setMove(x, y) {
      state.move = [x, y];
    },
    teleport({ x, z, yaw, pitch }) {
      const at = nearestOpen(loaded.walkGrid, [x ?? state.x, z ?? state.z]);
      if (at) [state.x, state.z] = at;
      if (yaw !== undefined) state.yaw = yaw;
      if (pitch !== undefined) state.pitch = pitch;
      settled = false;
    },
    // Frame times in milliseconds (CPU time to submit a frame, or to draw
    // and read one back in headless checks) and, where the GPU offers
    // timestamps, its time per pass.
    timings() {
      const sorted = [...frameTimes].sort((a, b) => a - b);
      const pick = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
      return { mode, frames: drawn, median: pick(0.5), p95: pick(0.95), gpu: lastStats?.timings ?? null, stats: lastStats };
    },
    dispose() {
      api.stop();
      mixer.dispose();
      engine?.dispose();
      webgl?.dispose();
      canvas?.remove();
      readbackCanvas?.remove();
    },
  };
  onStatus({ phase: "ready", mode });
  return api;
}
