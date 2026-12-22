// The boat deck, walked in the first person and drawn by Obscura
// (lib/obscura), vanta's own WebGPU engine. Everything the engine needs to
// know about this scene is answered here: what is static, the lamps in
// candela, the sky (lib/titanic/sky.js), the probe volume over the deck and
// how the eye adapts. Where WebGPU is missing, a plainer WebGL picture of
// the same scene stands in.
//
// Two ways onto the deck: `mode: "walk"`, the free walk at 11:40 p.m. with
// the letter to give, and `mode: "run"`, A Name in October's crossing at
// 2:03 a.m. (lib/titanic/crossing.js): the brief, the run past the crowd
// and the steam to John before the hymn, the letter, the hymn and the lab.
//
//   const game = await createBoatDeck({ host, onStatus, mode: "run" });
//   game.start(); game.dispose();
import { ACESFilmicToneMapping, AnimationClip, AnimationMixer, BufferAttribute, BufferGeometry, Color, DataTexture, Group, HemisphereLight, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PerspectiveCamera, QuaternionKeyframeTrack, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Vector3, VectorKeyframeTrack, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import photometry from "./photometry";
import walking from "./walk";
import skyShader from "./sky";
import { loadShip } from "./ship";
import bandLib from "./band";
import soundLib from "./sound";
import headsLib from "./heads";
import crossingLib from "./crossing";
import runLib from "./run";
import crowdLib from "./crowd";
import propsLib from "./props";
import readingLib from "./reading";
import hudText from "./hudText";
import surveyLib from "./survey";
import tailorLib from "./tailor";
import textures from "./textures";

const { CAMERA_WHITE_KELVIN, EXPOSURE, heldEv100 } = photometry;
const { nearestOpen, walk } = walking;
const { buildSky } = skyShader;
const { BAND, JOHN, SCENE, giveProgress, hymnParts, hymnShot, inReach, loadBand, reactionShot } = bandLib;
const { KEYS: ALL_SOUNDS, WALK_KEYS, bandPan, createMixer } = soundLib;
const { SKY_OFFSET, createCrossing } = crossingLib;
const { cameraOffsets } = runLib;
const { RUNNERS, TRUNKS, capsules: crowdCapsules, drawn: inSight, loadCrowd } = crowdLib;
const { PLACES, STANDS, poses, steamMotes } = propsLib;
const { letterInk, letterSheet, readingClip, readingTime } = readingLib;
const { CORNEA, HEADS, beheaded, collared, corneas } = headsLib;
const { tailor } = tailorLib;

// Where the band is heard from: the middle of the six.
const BAND_AT = [0, 2].map((axis) => BAND.reduce((sum, seat) => sum + seat.position[axis], 0) / BAND.length);

// Ogg Vorbis where the browser decodes it, AAC elsewhere.
const soundExtension = () => (typeof document !== "undefined" && document.createElement("audio").canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "m4a");

// The letter, as A Name in October gives it (games/folio/game/main.gd).
export const LETTER = "John,\n\nOn the eighth of October, Mary will have\na daughter. Johnann Law Hume Costin.\n\nLook at the first four letters. Every time\nshe signs her name, she\u2019ll write yours.\n\nWe built a room at our lab that rings\nwith five notes. We left the sixth for you.\n\nPlay it for her. We\u2019ll carry it home.\n\nThe night shift at Vers3Dynamics";

// Switch the whole band, or one musician, to a clip, crossfading, or at once
// (`fade` 0) on a cut. John has his letter only while he reads.
function setClip(musician, name, fade = 0.6) {
  const next = musician.actions[name];
  if (!next || musician.clip === name) return;
  const previous = musician.clip ? musician.actions[musician.clip] : musician.actions.play;
  next.reset();
  next.timeScale = musician.speed;
  next.play();
  if (previous && previous !== next) {
    if (fade > 0) previous.crossFadeTo(next, fade, false);
    else previous.stop();
  }
  musician.clip = name;
  if (musician.letter) musician.letter.visible = name === "read";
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

// John's third clip and the letter in his hand (lib/titanic/reading.js), made
// from his bones as they load and his idle clip. Without them he idles.
const TRACKS = { position: VectorKeyframeTrack, quaternion: QuaternionKeyframeTrack, scale: VectorKeyframeTrack };
function giveReading(musician) {
  const idle = musician.actions.idle?.getClip();
  if (!idle) return;
  const rig = {};
  musician.root.traverse((bone) => {
    if (bone.isBone) rig[bone.name] = { parent: bone.parent?.isBone ? bone.parent.name : null, position: bone.position.toArray(), quaternion: bone.quaternion.toArray() };
  });
  const { name, duration, tracks, letter } = readingClip(rig, idle);
  const clip = new AnimationClip(name, duration, tracks.map((track) => new TRACKS[track.name.split(".")[1]](track.name, track.times, track.values)));
  musician.actions.read = musician.mixer.clipAction(clip);

  const { positions, normals, uvs, index } = letterSheet();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  const { data, width, height } = letterInk(LETTER);
  const map = new DataTexture(data, width, height);
  Object.assign(map, { colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  const sheet = new Mesh(geometry, new MeshStandardMaterial({ map, roughness: 0.9, metalness: 0 }));
  sheet.name = "John's letter";
  sheet.position.fromArray(letter.position);
  sheet.quaternion.fromArray(letter.quaternion);
  sheet.castShadow = true;
  sheet.receiveShadow = true;
  sheet.visible = false;
  musician.root.getObjectByName("handL").add(sheet);
  musician.letter = sheet;
}

// Everyone aboard: A Name in October's own bones and clips, dressed in new
// bodies (scripts/dressCast.py).
const castUrl = (role) => `/titanic/cast/${role}.glb`;

// The twill everyone's clothes are woven in (lib/titanic/tailor.js), made
// once, when the first of them arrives.
let twill = null;
function clothe(root) {
  if (!twill) {
    const { normal, width, depth } = textures.makeSurface("wool");
    twill = new DataTexture(normal, width, depth);
    Object.assign(twill, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
  }
  root.traverse((object) => {
    if (object.isMesh) tailor(object.material, twill);
  });
}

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
      if (musician.role === JOHN.role) giveReading(musician);
      clothe(musician.root);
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

// The run's crowd (lib/titanic/crowd.js): each role's model loaded once and
// cloned, bones and all, for everyone who wears it, playing their pose
// ("fear", or "run" for the runners) at their own tempo and place in it. A
// role that will not load is left out; if none will, the deck is empty.
async function seatCrowd(scene) {
  const loader = new GLTFLoader();
  try {
    const { people } = await loadCrowd({
      load: (role) => loader.loadAsync(castUrl(role)),
      clone: (source) => cloneSkinned(source),
      mixerFor: (root, clips) => {
        const mixer = new AnimationMixer(root);
        return { mixer, actions: Object.fromEntries(clips.map((clip) => [clip.name, mixer.clipAction(clip)])) };
      },
    });
    const group = new Group();
    group.name = "The crowd";
    for (const person of people) {
      clothe(person.root);
      group.add(person.root);
      person.index = person.kind === "runner" ? RUNNERS.indexOf(person.row) : -1;
      person.yaw = person.root.rotation.y;
      strike(person, person.pose, 0);
    }
    scene.add(group);
    return people;
  } catch {
    return [];
  }
}

// One of the crowd into a pose, crossfading from the last.
function strike(person, pose, fade = 0.18) {
  const next = person.actions[pose];
  if (!next) return;
  const previous = person.current ? person.actions[person.current] : null;
  next.reset();
  next.timeScale = person.speed;
  next.play();
  if (!previous) next.time = person.phase * next.getClip().duration;
  else if (previous !== next) previous.crossFadeTo(next, fade, false);
  person.current = pose;
}

// The pieces of the set the run moves (lib/titanic/ship.js PROPS), placed
// as world.gd places them; five loose trunks and three folio stands are
// copies of one. In the walk the valve is shut, the gate open, the line
// and the trunks gone.
function placeProps(scene, props) {
  const group = new Group();
  group.name = "The run's props";
  const pieces = { trunks: [] };
  const has = (name) => (props.get(name)?.children.length ?? 0) > 0;
  for (const name of ["Wheel", "Manometer", "Gate", "Line"]) {
    if (!has(name)) continue;
    const prop = props.get(name);
    prop.position.fromArray(PLACES[name]);
    group.add(prop);
    pieces[name] = prop;
  }
  if (has("LooseTrunk")) {
    pieces.trunks = TRUNKS.map(() => {
      const trunk = props.get("LooseTrunk").clone();
      group.add(trunk);
      return trunk;
    });
  }
  if (has("Stand")) {
    for (const place of STANDS) {
      const stand = props.get("Stand").clone();
      stand.position.fromArray(place.position);
      stand.rotation.set(0, place.yaw, 0);
      stand.scale.set(1, place.scaleY, 1);
      group.add(stand);
    }
  }
  scene.add(group);
  return pieces;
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
        const parts = [];
        musician.root.traverse((object) => {
          if (object.isSkinnedMesh && object.geometry.index) parts.push(object);
        });
        const bones = parts[0]?.skeleton.bones ?? [];
        const head = bones.findIndex((bone) => bone.name === "head");
        if (head < 0) return;
        const eyes = bones.findIndex((bone) => bone.name === "eyes");
        for (const [part, kept] of beheaded(parts, [head, eyes].filter((i) => i >= 0))) {
          if (kept.length) part.geometry.setIndex(new BufferAttribute(kept, 1));
          else part.removeFromParent();
        }
        gltf.scene.traverse(({ geometry }) => {
          if (!geometry) return;
          const neck = collared(geometry.attributes.position.array, geometry.attributes.normal.array);
          geometry.setAttribute("position", new BufferAttribute(neck.positions, 3));
          geometry.setAttribute("normal", new BufferAttribute(neck.normals, 3));
        });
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
// (lib/obscura/glare.js). An eighth of it, about what a good lens scatters:
// the whole of it hid the lamps' own shape and the people under them.
const EYE_GLARE = { age: 30, pigmentation: 0.5, keep: 0.2, threshold: 1, share: 0.12 };

const isPhone = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false);

// A busy GPU can take seconds to answer; one that never does is taken for
// none, or the deck would never open.
const ADAPTER_WAIT = 15000;
async function webgpuAvailable() {
  if (typeof navigator === "undefined" || !navigator.gpu) return false;
  let timer;
  const never = new Promise((resolve) => {
    timer = setTimeout(resolve, ADAPTER_WAIT, null);
  });
  try {
    return Boolean(await Promise.race([navigator.gpu.requestAdapter({ powerPreference: "high-performance" }), never]));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// `backlit`: whether the camera is on a face against lamps (the close-up).
// `lamps`: the level the deck's lamps and lit windows burn at (the run's
// dips and blackout). `capsules` and `particles`: the people, for the
// traced lamp shadows and the probes, and the steam.
// The ship survey lights the exterior as a model is lit (survey.gd's
// study: a warm key from above the port bow, ship.gdshader).
const STUDY_LUX = 2;
const STUDY_KEY = (() => {
  const [x, y, z] = [-0.73, 0.81, 0.58];
  const n = Math.hypot(x, y, z);
  return { direction: [x / n, y / n, z / n], color: [0.782, 0.729, 0.69], illuminance: STUDY_LUX, angularRadius: 0.0047 };
})();

function bridgeFor(defaultBridge, { backlit = () => false, lamps = () => 1, capsules = () => null, particles = () => null, study = () => false } = {}) {
  return {
    classify: (object) => (object.isLight ? "group" : defaultBridge.classify(object)),
    isStatic: (object) => object.userData.titanicStatic === true,
    emissive: (material) => (material.userData?.nits ?? 0) * lamps(),
    capsules: () => capsules(),
    particles: () => particles(),
    light(light) {
      if (!light.isPointLight || !light.visible) return null;
      const candela = light.userData.candela;
      const level = lamps();
      return {
        position: [light.position.x, light.position.y, light.position.z],
        range: light.distance,
        color: candela.map((channel) => channel * level),
        radius: light.userData.radius ?? 0.035,
        direction: [0, -1, 0],
        cosOuter: -1,
        cosInner: -1,
        decay: 2,
        kind: 0,
      };
    },
    // No sun and no moon: the night sky reaches the deck through the probes.
    sun: () => (study() ? STUDY_KEY : { direction: [0, 1, 0], color: [1, 1, 1], illuminance: 0, angularRadius: 0.0047 }),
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

// The best crossing, kept in the browser (lib/titanic/hudText.js).
const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const readBest = () => hudText.readBest(browserStorage());
const keepBest = (seconds) => hudText.keepBest(browserStorage(), seconds);

export async function createBoatDeck({ host, onStatus = () => {}, onStory = () => {}, shipUrl = "/titanic/olympic.glb", deckUrl = "/titanic/deck.json", forceWebgl = false, mode = "walk", passage = "clock" } = {}) {
  const isRun = mode === "run";
  const phone = isPhone();
  const readback = typeof window !== "undefined" && Boolean(window.__obscuraReadback);
  onStatus({ phase: "loading", progress: 0 });
  const loaded = await loadShip({ shipUrl, deckUrl, textureSize: phone ? 256 : 512, onProgress: (progress) => onStatus({ phase: "loading", progress }) });
  const scene = new Scene();
  scene.add(loaded.ship);
  const [musicians, people] = await Promise.all([seatBand(scene), isRun ? seatCrowd(scene) : []]);
  const props = placeProps(scene, loaded.props);
  const john = musicians.find((musician) => musician.role === "violin_scarf") ?? null;
  const faceAt = new Vector3();
  const stillShots = () => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  // The story on the deck: walking (with the letter to give), the letter,
  // the quiet beat, the hymn, and the end.
  const story = { phase: "walk", give: 0, near: false, time: 0, touchGive: false };
  const mixer = createMixer({
    keys: isRun ? ALL_SOUNDS : WALK_KEYS,
    makeContext: () => new (window.AudioContext || window.webkitAudioContext)(),
    load: async (key) => {
      const response = await fetch(`/titanic/sound/${key}.${soundExtension()}`);
      if (!response.ok) throw new Error(`${key}: ${response.status}`);
      return response.arrayBuffer();
    },
  });
  if (!isRun) mixer.enter("walk");
  const tell = () =>
    isRun
      ? onStory({ mode, phase: crossing.phase, give: crossing.run.give, near: crossing.run.action === "john", hasBand: Boolean(john) })
      : onStory({ mode, phase: story.phase, give: story.give, near: story.near, hasBand: Boolean(john) });
  // The band rests while John reads, his place on the page by the scene's
  // clock.
  const rest = () => musicians.forEach((musician) => setClip(musician, musician.actions.read ? "read" : "idle"));
  const read = (phase, time) => {
    if (john?.clip !== "read") return;
    john.actions.read.timeScale = 0;
    john.actions.read.time = readingTime(phase, time);
  };
  const enter = (phase) => {
    story.phase = phase;
    story.time = 0;
    mixer.enter(phase);
    if (phase === "letter" || phase === "quiet") rest();
    if (phase === "hymn") musicians.forEach((musician) => setClip(musician, "play", musician.clip === "read" ? 0 : 1.2));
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

  const state = { ...START, time: 0, keys: new Set(), move: [0, 0], look: [0, 0], running: false, brace: false, guide: false };
  const startAt = nearestOpen(loaded.walkGrid, [START.x, START.z]) ?? [START.x, START.z];
  [state.x, state.z] = startAt;

  // The crossing (run mode): it moves `state` as the player.
  const crossing = isRun
    ? createCrossing({ mixer, player: state, walkGrid: loaded.walkGrid, passage, best: readBest(), onBest: keepBest, calm: stillShots })
    : null;
  let begun = false;
  let surveying = null;
  let shownPhase = null;
  // The people drawn this frame, for the capsules.
  const seen = [];

  let engine = null;
  let webgl = null;
  let canvas = null;
  let readbackCanvas = null;
  let drawnBy = "webgl";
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
      engine.setScene(scene, bridgeFor(obscura.defaultBridge, {
        backlit: () => (isRun ? crossing.phase : story.phase) === "quiet",
        lamps: () => (isRun ? crossing.lampLevel() : 1),
        capsules: () => (isRun ? crowdCapsules(seen, [camera.position.x, camera.position.z]) : null),
        study: () => Boolean(surveying),
        particles: () => (isRun && (crossing.phase === "brief" || crossing.phase === "run") ? steamMotes(crossing.crowd.t, crossing.run.pressure, camera.position.z) : null),
      }));
      drawnBy = "obscura";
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
    drawnBy = "webgl";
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
      lamp.intensity = index < WEBGL_LAMPS ? lamp.userData.brightness * (isRun ? crossing.lampLevel() : 1) : 0;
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

  // The run's props as the run has them: the valve, its gauge, the gate,
  // the line, the trunks. The walk's are set once: shut, open, gone.
  const poseProps = (t, { pressure, gate, saved }, trunks = null) => {
    const pose = poses(t, { pressure, gate, saved });
    for (const name of ["Wheel", "Manometer", "Gate"]) props[name]?.rotation.set(...pose[name]);
    if (props.Line) props.Line.visible = pose.Line;
    props.trunks.forEach((trunk, i) => {
      const at = trunks?.[i];
      trunk.visible = Boolean(at) && Math.abs(TRUNKS[i].rest + camera.position.z) < 41;
      if (!trunk.visible) return;
      trunk.position.set(at.x, at.y, at.z);
      trunk.rotation.set(at.pitch, at.yaw, at.roll);
    });
  };
  if (!isRun) poseProps(0, { pressure: 1, gate: 1, saved: true });

  // The crowd where the crossing has them, drawn within 45 m of the eye
  // (79 m in the hymn); a person not drawn is not animated.
  const poseCrowd = (dt) => {
    const { world, phase, crowd } = crossing;
    const shown = phase !== "return" && phase !== "lost";
    const eye = [camera.position.x, camera.position.z];
    seen.length = 0;
    for (const person of people) {
      const root = person.root;
      let inRange = true;
      if (person.kind === "runner") {
        const runner = world.runners[person.index];
        root.position.x = runner.x;
        root.position.z = runner.z;
        inRange = runner.inRange;
      } else if (person.kind === "trapped") {
        root.position.x = world.trapped.x;
        root.position.z = world.trapped.z;
        inRange = world.trapped.inRange;
        const freed = crowd.freedAt >= 0;
        if (freed !== (person.current === "run")) {
          strike(person, freed ? "run" : "fear");
          root.rotation.y = freed ? Math.PI : person.yaw;
        }
      }
      const visible = shown && inRange && inSight([root.position.x, root.position.z], eye, { hymn: phase === "hymn" });
      root.visible = visible;
      if (!visible) continue;
      person.mixer.update(dt);
      seen.push({ x: root.position.x, z: root.position.z, scale: person.row.scale ?? 1 });
    }
    for (const musician of musicians) seen.push({ x: musician.root.position.x, z: musician.root.position.z, scale: 1 });
  };

  // The band through the crossing: the waltz from the start, silent at the
  // letter, the hymn's entrances (score_hymn); John turns to the player.
  const poseBand = () => {
    if (john) john.root.rotation.y = crossing.johnYaw;
    if (crossing.phase !== "hymn") return;
    const parts = hymnParts(crossing.time);
    for (const musician of musicians) {
      const part = parts[musician.seat];
      if (musician.clip !== part.clip) {
        setClip(musician, part.clip, musician.clip === "read" ? 0 : 0.26);
        if (part.clip === "play") musician.actions.play.time = 0.13 * musician.seat;
      }
      const action = musician.actions[part.clip];
      if (action) action.timeScale = part.speed;
    }
  };

  const setFov = (fov) => {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  // The close-up as John reads, and the hymn's shots.
  const aimStory = (phase, time) => {
    const face = john ? faceOf(john, faceAt) : null;
    const shot = phase === "quiet" ? reactionShot(time, face ? { face } : {}) : hymnShot(time, { still: stillShots() });
    camera.position.set(...shot.position);
    camera.lookAt(...shot.target);
    setFov(shot.fov);
  };

  // A new phase of the crossing: the band's clips, and the page told.
  const onPhase = (phase) => {
    shownPhase = phase;
    settled = false;
    if (phase === "brief") {
      for (const musician of musicians) {
        setClip(musician, "play");
        if (musician.actions.play) musician.actions.play.timeScale = musician.speed;
      }
    }
    if (phase === "letter" || phase === "quiet") rest();
    if (phase === "run") camera.rotation.order = "YXZ";
    tell();
  };

  // What the player is doing: the stick and keys, sprint, use, brace and
  // the signal (Q, in Untimed).
  const runInput = (dt) => {
    const keys = state.keys;
    const forward = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + state.move[1];
    const strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + state.move[0];
    state.yaw -= ((keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0)) * LOOK.keys * dt;
    return {
      move: [strafe, forward],
      run: state.running,
      use: keys.has("KeyE") || story.touchGive,
      brace: keys.has("Space") || state.brace,
      guide: keys.has("KeyQ") || state.guide,
    };
  };

  // The ship survey (survey.gd), opened from the logbook: the crossing
  // waits, and the camera orbits a station of the exterior.
  const surveyFrame = (dt) => {
    const keys = state.keys;
    surveyLib.tick(surveying, dt, {
      left: keys.has("KeyA"),
      right: keys.has("KeyD"),
      up: keys.has("KeyW"),
      down: keys.has("KeyS"),
      closer: keys.has("ArrowUp"),
      farther: keys.has("ArrowDown"),
    });
    const shot = surveyLib.pose(surveying);
    camera.rotation.order = "XYZ";
    camera.position.set(...shot.position);
    camera.lookAt(...shot.target);
    camera.rotateX(shot.tilt);
    setFov(shot.fov);
    camera.updateMatrixWorld(true);
    const ahead = camera.getWorldDirection(listenAt);
    mixer.listener({ position: [camera.position.x, camera.position.y, camera.position.z], yaw: Math.atan2(-ahead.x, -ahead.z) });
    mixer.update(dt, {});
  };

  // A frame of the crossing.
  const runFrame = (dt) => {
    crossing.tick(dt, runInput(dt));
    if (crossing.phase !== shownPhase) onPhase(crossing.phase);
    const phase = crossing.phase;
    if (phase === "brief") {
      const shot = crossing.briefShot();
      camera.position.set(...shot.position);
      camera.lookAt(...shot.target);
      setFov(shot.fov);
    } else if (phase === "run") {
      const offsets = cameraOffsets(crossing.run, { calm: stillShots() });
      camera.position.set(state.x, offsets.y, state.z);
      camera.rotation.set(state.pitch + offsets.pitch, state.yaw + offsets.yaw, offsets.roll);
      setFov(offsets.fov);
    } else if (phase === "quiet" || phase === "hymn") aimStory(phase, crossing.time);
    camera.updateMatrixWorld(true);
    poseCrowd(dt);
    poseBand();
    const { run } = crossing;
    poseProps(crossing.crowd.t, { pressure: run.pressure, gate: run.gate, saved: run.saved }, crossing.world.trunks);
    const ahead = camera.getWorldDirection(listenAt);
    mixer.listener({ position: [camera.position.x, camera.position.y, camera.position.z], yaw: Math.atan2(-ahead.x, -ahead.z) });
    mixer.update(dt, crossing.mix());
  };
  const listenAt = new Vector3();
  const markAt = new Vector3();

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
    if (isRun) read(crossing.phase, crossing.time);
    else read(story.phase, story.time);
    for (const musician of musicians) musician.mixer.update(dt);
    if (surveying) surveyFrame(dt);
    else if (isRun) runFrame(dt);
    else {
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
        aimStory(story.phase, story.time);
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
    }
    const frameState = { dt, time: state.time + (isRun ? SKY_OFFSET : 0), night: 1, ev: EXPOSURE.start, metered: true, ambient: 0.002, indirect: true, still: false };
    // Nothing is drawn behind the lab and the lost card.
    const hidden = isRun && !surveying && (crossing.phase === "return" || crossing.phase === "lost");
    if (hidden) settled = true;
    else if (engine) {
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
    mode: drawnBy,
    walkGrid: loaded.walkGrid,
    band: musicians.map((musician) => musician.role),
    // "walk" or "run".
    game: mode,
    crowd: people.length,
    get story() {
      if (isRun) return { mode, phase: crossing.phase, give: crossing.run.give, near: crossing.run.action === "john", time: crossing.time };
      return { mode, phase: story.phase, give: story.give, near: story.near, time: story.time };
    },
    // From the letter to the quiet beat; from the end back to walking.
    proceed() {
      if (isRun) crossing.proceed();
      else if (story.phase === "letter") enter("quiet");
      else if (story.phase === "end") enter("walk");
    },
    // The crossing (run mode). Begin again, as Rewind does, perhaps in
    // another passage ("clock", "lastCall" or "free").
    begin({ passage: next } = {}) {
      if (!isRun) return;
      begun = true;
      crossing.begin({ passage: next ?? crossing.passage });
      shownPhase = null;
      settled = false;
    },
    // From the brief to the deck.
    skip() {
      crossing?.skip();
    },
    // The use key's (or button's) press: the gate's latch is caught on one.
    press() {
      crossing?.press();
    },
    brace(held) {
      state.brace = Boolean(held);
    },
    // Use, held from a click or the USE button: the latch is caught as it
    // goes down.
    use(held) {
      if (held && !story.touchGive && isRun) crossing.press();
      story.touchGive = Boolean(held);
    },
    // Sprint, as Shift does (the Run button toggles it).
    sprint(on) {
      state.running = Boolean(on);
    },
    // The signal's tone and a larger marker (Q, or Find).
    signal() {
      crossing?.signal();
    },
    // Touch: hold to follow the signal (Untimed).
    guide(held) {
      state.guide = Boolean(held);
    },
    // Return to lab, from the hymn.
    home() {
      crossing?.home();
    },
    // The ship survey: open() from the logbook, close() back to it. While
    // it is open the crossing does not run; its sounds stop and the sea
    // and wind play (survey.gd start and finish).
    survey: {
      open() {
        if (!isRun || surveying) return;
        surveying = surveyLib.createSurvey({ calm: stillShots() });
        mixer.stopAll();
        mixer.enter("survey");
        settled = false;
      },
      close() {
        if (!surveying) return;
        surveying = null;
        mixer.stopAll();
        mixer.enter(crossing.phase);
        if (crossing.phase === "run") camera.rotation.order = "YXZ";
        settled = false;
      },
      get active() {
        return Boolean(surveying);
      },
      step(n) {
        if (!surveying) return;
        mixer.one("paper", { db: -18, rate: 1.21 });
        surveyLib.step(surveying, n, { calm: stillShots() });
        settled = false;
      },
      reset() {
        if (surveying) surveyLib.change(surveying, surveying.index, { calm: stillShots() });
        settled = false;
      },
      orbit(dx, dy) {
        if (surveying) surveyLib.orbit(surveying, dx, dy);
        settled = false;
      },
      zoom(f) {
        if (surveying) surveyLib.zoom(surveying, f);
        settled = false;
      },
    },
    // In the lab: one of the six notes, 0 to 5.
    chime(i) {
      crossing?.chime(i);
    },
    // What the page shows over the crossing, with the marker of where to go
    // next on the screen (x and y from 0 to 1). Behind the eye it waits at
    // the edge it would turn toward (task_marker).
    get hud() {
      if (!isRun) return null;
      if (surveying) {
        const stop = surveyLib.STOPS[surveying.index];
        return { phase: "survey", mode, survey: { index: surveying.index, count: surveyLib.STOPS.length, label: surveyLib.label(surveying), name: stop.name, lines: stop.lines, fade: surveying.fade } };
      }
      const hud = crossing.hud();
      const [x, y, z] = hud.destination;
      markAt.set(x - camera.position.x, y - camera.position.y, z - camera.position.z);
      const ahead = camera.getWorldDirection(listenAt).dot(markAt) > 0;
      const right = listenAt.setFromMatrixColumn(camera.matrixWorld, 0).dot(markAt) >= 0;
      markAt.set(x, y, z).project(camera);
      const marker = ahead ? { x: (markAt.x + 1) / 2, y: (1 - markAt.y) / 2 } : { x: right ? 1 : 0, y: 0.467 };
      return { ...hud, mode, marker: { ...marker, ahead, meters: hud.meters } };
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
      if (isRun) {
        begun = true;
        crossing.jump(phase, time);
        crossing.held = hold;
        shownPhase = null;
      } else {
        enter(phase);
        story.time = time;
        story.held = hold;
      }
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
      // The crossing begins when the deck is first shown (after the page
      // has let the sound start, so the brief is heard from its first note).
      if (isRun && !begun && !surveying) api.begin();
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
    // Keys in the crossing: E (or Enter) uses, Q sends the signal, Enter
    // skips the brief and 1 to 6 sound the lab's notes.
    keyDown(code) {
      const fresh = !state.keys.has(code);
      state.keys.add(code);
      if (surveying) {
        if (!fresh) return;
        if (code === "ArrowLeft") api.survey.step(-1);
        else if (code === "ArrowRight" || code === "Enter" || code === "Space") api.survey.step(1);
        else if (code === "KeyR") api.survey.reset();
        return;
      }
      if (code === "ShiftLeft" || code === "ShiftRight") state.running = true;
      if (!isRun || !fresh) return;
      if (code === "Enter" && crossing.phase === "brief") crossing.skip();
      else if (code === "KeyE" || code === "Enter") crossing.press();
      else if (code === "KeyQ") crossing.signal();
      const digit = /^Digit([1-6])$/.exec(code);
      if (digit) crossing.chime(Number(digit[1]) - 1);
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
      return { mode: drawnBy, frames: drawn, median: pick(0.5), p95: pick(0.95), gpu: lastStats?.timings ?? null, stats: lastStats };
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
  onStatus({ phase: "ready", mode: drawnBy });
  return api;
}
