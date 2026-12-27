/**
 * The studio, as a three.js scene with a small imperative API.
 *
 * The React page owns every decision (what is open, what is playing, what the
 * visitor has found); this module owns pixels and the camera. It never touches
 * the DOM outside its host element, never plays sound, and runs its loop only
 * when there is something to draw, following lib/studio/quality.js.
 */
import {
  AdditiveBlending,
  Box3,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  SpotLight,
  Ray,
  Raycaster,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import archiveModels from "../../displayPedestalModels.json";
import { createEventHorizonArchive } from "../../eventHorizonArchive";
import signalExperience from "../../signalExperience";
import instruments from "../instruments";
import hallNotes from "../hallNotes";
import layoutModel from "../layout";
import navigation from "../navigation";
import quality from "../quality";
import { buildArchitecture, SUN_POSITION, SUN_TARGET } from "./architecture";
import { applyMaterialTier, createKit, createMaterials, disposeTree, HDR_GAIN, setSourceGain } from "./kit";
import turntable from "../turntable";
import { lightStudio, tintDaylight } from "./studioLight";
import { createDaylightVolume } from "./daylightVolume";
import { createFloorReflection, includeInReflection } from "./planar";
import { createRoomProbes } from "./roomProbes";
import { applySurfaceContact } from "./surfaceContact";
import { applySurfaceLight } from "./surfaceLight";
import { bakeFloorContact } from "./floorContact";
import { createSurfaceLibrary } from "./surfaces";
import { createPost, TONE_MAPPING } from "./post";
import { SUN_RANGE, createUltra } from "./ultra";
import { setSkyRadiance } from "./lakeside";
import exposure from "../exposure";
import lens from "../lens";
import { addPendants, loadImageTexture } from "./props";
import { createLightPrint } from "./lightPrint";
import { hangHallMobile } from "./hallMobile";
import { fitResonancePanels } from "./resonance";
import { plantTerraceMaples } from "./terraceMaples";
import { createBodyShadow } from "./bodyShadow";
import { loadChrisw } from "./chrisw";
import avatarPresence from "../avatarPresence";
import { buildRooms } from "./rooms";
import { drawMonitor, drawRackScope, drawScope, drawSynthDisplay } from "./screens";
import { createGlowTexture, createMarkerTexture, createRandom, createWashTexture } from "./textures";

const { ARCHIVE_DETAIL } = signalExperience;
const { chladni, chladniModeAt, envelopeAt, followLevel, stepGrains, WAVEFORMS, SYNTH_LIMITS } = instruments;
const { zoneAt } = layoutModel;
const {
  clamp,
  easeInOutCubic,
  findPath,
  glideDuration,
  hasLineOfSight,
  pathLength,
  pointAlong,
  poseFromView,
  resolveCollisions,
  shortestAngle,
  stepGait,
  stepWalker,
  yawToward,
} = navigation;
const { FAR_FOCUS, NEAR_FOCUS, apertureRadius, fieldOfView } = lens;
const { TIERS, createFrameGovernor, lowerTier, nextUltraScale, resolveStudioMode, resolveStudioPixelRatio } = quality;

const HIDDEN_KINDS = new Set(["thread"]);
const PITCH_LIMIT = Math.PI / 2 - 0.05;
const LOOK_SENSITIVITY = 0.0042;

const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createStudio({
  host,
  layout,
  practice,
  documents = [],
  tierId = "high",
  reducedMotion = false,
  isMobile = false,
  fonts,
  events = {},
}) {
  const emit = (name, ...args) => {
    try {
      events[name]?.(...args);
    } catch (error) {
      console.warn(`Studio event ${name} failed.`, error);
    }
  };

  let tier = TIERS[tierId] ?? TIERS.medium;
  let autoQuality = true;
  let motionReduced = reducedMotion;

  /* ------------------------------------------------------------ renderer */

  const renderer = new WebGLRenderer({
    antialias: tier.id !== "low",
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = SRGBColorSpace;
  // The film curve and exposure live in post.js and lib/studio/exposure.js:
  // metered on the HDR tiers, fixed by day and night on Light.
  renderer.toneMapping = TONE_MAPPING;
  renderer.toneMappingExposure = exposure.fixedExposure(0);
  renderer.shadowMap.enabled = tier.shadowMapSize > 0;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setPixelRatio(resolveStudioPixelRatio(window.devicePixelRatio, tier.id, isMobile));
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x050806);
  scene.fog = new FogExp2(0x6e5c4a, 0.006);
  const camera = new PerspectiveCamera(isMobile ? 70 : 62, 1, 0.05, 160);

  const shadow = createBodyShadow();
  const shared = { uBody: { value: shadow.data }, uBodyVisible: { value: 0 },
    uNight: { value: 0 }, uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() } };

  // Until the room has been built and can light itself, a neutral studio
  // environment stands in.
  const canFilterHDR = renderer.extensions.has("EXT_color_buffer_float");
  const pmrem = canFilterHDR ? new PMREMGenerator(renderer) : null;
  const standIn = new RoomEnvironment();
  const environmentTarget = pmrem?.fromScene(standIn, 0.04, 0.1, 100, { size: 64 });
  standIn.dispose();
  const environment = environmentTarget?.texture ?? null;
  scene.environment = environment;
  scene.environmentIntensity = 0.2;

  let post = null;
  // The Obscura engine while the tier is Ultra (scene/ultra.js).
  let ultra = null;
  // The share of the canvas's resolution Ultra draws at (quality.js).
  let ultraScale = 1;
  // Where the visitor has put the sun, in degrees; null is where it was.
  let sunHeight = null;
  // The hand camera: null, or { focalLength, fStop, focus } (mm, f-number or
  // 0 for everything sharp, metres). lib/studio/lens.js.
  let handCamera = null;
  // Whether the picture is rendered in high dynamic range (and so blooms).
  let hdr = false;
  let compensation = 0;

  /* -------------------------------------------------------------- lights */

  // Skylight from the windows above, warm bounce from the oak below.
  const hemi = new HemisphereLight(0xe3efff, 0xa17f62, 0.42);
  scene.add(hemi);

  // Late-afternoon sun, low in the north-north-west, through the glass.
  const sun = new DirectionalLight(0xffd8a6, 4.6);
  sun.position.copy(SUN_POSITION);
  sun.target.position.copy(SUN_TARGET);
  scene.add(sun, sun.target);
  let hasDaylight = false;
  const setAmbientFill = () => {
    const lightTier = tier.id === "low";
    const ambient = hasDaylight ? 0.12 : 0.42;
    hemi.intensity = lightTier ? ambient * 1.8 : ambient;
  };
  const configureShadows = () => {
    const enabled = tier.shadowMapSize > 0;
    renderer.shadowMap.enabled = enabled;
    sun.castShadow = enabled;
    if (enabled) {
      // The sun, walls and furniture are fixed while the viewer walks.
      sun.shadow.autoUpdate = false;
      sun.shadow.needsUpdate = true;
      sun.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 7.5, bottom: -7.5, near: 1, far: 56 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.bias = -0.00018;
      sun.shadow.normalBias = 0.009;
      sun.shadow.radius = tier.softShadows ? 2.2 : 1;
    }
    // Without shadows a directional light shines through the ceiling, so it
    // gives way to the room's own light.
    sun.visible = enabled;
    setAmbientFill();

    // The softbox throws the one other shadow in the building: soft, close,
    // and only where the visitor first looks.
    const key = dyn.keyLight;
    const keyShadow = enabled && tier.keyShadow > 0;
    key.castShadow = keyShadow;
    if (keyShadow) {
      key.shadow.autoUpdate = false;
      key.shadow.needsUpdate = true;
      key.shadow.mapSize.set(tier.keyShadow, tier.keyShadow);
      key.shadow.map?.dispose();
      key.shadow.map = null;
      key.shadow.camera.near = 0.4;
      key.shadow.camera.far = 9;
      key.shadow.bias = -0.0006;
      key.shadow.normalBias = 0.02;
      key.shadow.radius = 9;
    }
  };

  /* ------------------------------------------------------------ building */

  const loader = new TextureLoader();
  const images = new Map();
  let dirty = true;
  const loadImage = (src) => {
    if (!images.has(src)) {
      images.set(
        src,
        loadImageTexture(loader, src, Math.min(tier.anisotropy * 2, 16), () => {
          dirty = true;
          wake();
        })
      );
    }
    return images.get(src);
  };

  const glowTexture = createGlowTexture();
  let surfacesReady = false;
  const surfaces = createSurfaceLibrary(Math.min(renderer.capabilities.getMaxAnisotropy(), tier.anisotropy), {
    onChange() { dirty = true; wake(); },
    onReady() {
      surfacesReady = true;
      roomProbes.update();
    },
  });
  const materials = createMaterials(tier, surfaces);
  const kit = createKit();
  const ctx = {
    kit,
    m: materials,
    surfaces,
    scene,
    layout,
    practice,
    documents,
    tier,
    fonts,
    labels: [],
    accents: [],
    sources: [],
    random: createRandom(1987),
    washTexture: createWashTexture(),
    loadImage,
    glowTexture,
  };

  const architecture = buildArchitecture({ kit, materials, layout, tier, scene, shared, surfaces });
  plantTerraceMaples(scene, materials, isMobile);
  const ordered = hallNotes.voices(practice.channels).map((voice, i) => ({
    ...voice, spill: new Color([0xff8b54, 0xffca68, 0x68f5cb, 0xfff0bf, 0x9fceff][i]),
  }));
  const mobile = hangHallMobile(scene, materials, ordered);
  const lightPrint = createLightPrint(scene, ordered);
  const dyn = buildRooms(ctx);
  const updatePanels = fitResonancePanels(ctx, shared, ordered);
  const pendants = addPendants(ctx);
  const lighting = lightStudio({ sun, hemi, dyn, scene, shared, shafts: architecture.shafts });
  const contactSurfaces = applySurfaceContact(kit.flush(scene), surfaces, layout);

  const reflection = createFloorReflection();
  shared.planar = reflection.uniforms;
  const roomProbes = createRoomProbes(surfaces);
  const volume = createDaylightVolume(layout.studio, surfaces, () => {
    hasDaylight = true;
    setAmbientFill();
  });
  tintDaylight(scene, shared, roomProbes.uniforms, volume.uniforms);
  const floorContact = bakeFloorContact(renderer, scene, layout.studio.bounds, isMobile ? 384 : 640);
  const surfaceLight = applySurfaceLight(scene, surfaces, () => {
    dirty = true;
    wake();
  });
  dyn.lamp.light.name = "Transport/reading";
  dyn.monitorLight.name = "Transport/monitor";
  const idleMonitor = dyn.monitorLight.color.clone();
  const excitedMonitor = new Color();
  const pendantLights = new Map();
  pendants.forEach((pendant, id) => {
    const light = new SpotLight(0xffdbb7, 2.4, 9, 1.38, 0.86, 2);
    light.name = "Transport/" + id;
    light.position.set(pendant.room.pendant.x, pendant.room.pendant.y - 0.03, pendant.room.pendant.z);
    light.target.position.set(pendant.room.pendant.x, 0, pendant.room.pendant.z);
    scene.add(light, light.target);
    pendantLights.set(id, light);
  });

  // The Event Horizon Archive, built by the same module as the home page's
  // hero, mounted inside its instrument.
  const archive = createEventHorizonArchive({
    detail: ARCHIVE_DETAIL[tier.archiveDetail] ?? ARCHIVE_DETAIL.reduced,
    model: archiveModels[0],
    embedded: true,
  });
  dyn.archiveMount.add(archive.root);
  archive.setPixelRatio(renderer.getPixelRatio());
  archive.update(9.4, camera);

  // The archive's shaders write display-ready colour, which is right when
  // they draw straight to the screen. In the high-dynamic-range pipeline
  // everything is linear until the last pass, so their output is converted on
  // the way out. One shared switch covers every layer, on every tier.
  const archiveLinear = { value: 0 };
  const linearizeArchive = () => {
    archive.root.traverse((child) => {
      const material = child.material;
      if (!material?.isShaderMaterial || material.userData.linearized) return;
      material.userData.linearized = true;
      material.uniforms.uLinearOutput = archiveLinear;
      material.fragmentShader =
        "uniform float uLinearOutput;\n" +
        material.fragmentShader.replace(
          /\}\s*$/,
          "  gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(max(gl_FragColor.rgb, vec3(0.0)), vec3(2.2)) * 1.7, uLinearOutput);\n}"
        );
      material.needsUpdate = true;
    });
  };
  linearizeArchive();

  includeInReflection(scene);
  const applyTier = () => {
    renderer.setPixelRatio(resolveStudioPixelRatio(window.devicePixelRatio, tier.id, isMobile));
    shared.uPixelRatio.value = renderer.getPixelRatio();
    archive.setPixelRatio(renderer.getPixelRatio());
    configureShadows();
    // Keep the cloth spines readable when the shelf spots are omitted.
    ctx.bindings.emissiveMap = ctx.bindings.map;
    ctx.bindings.emissive.set(0xffcb94);
    ctx.bindings.emissiveIntensity = tier.accentLights ? 0 : .54;
    ctx.accents.forEach((light) => {
      light.visible = tier.accentLights;
    });
    architecture.dust.visible = tier.dust > 0;
    architecture.dust.geometry.setDrawRange(0, tier.dust);
    reflection.dispose();

    // Post-processing follows the tier, and with it how bright a light
    // source may be drawn.
    if ((post?.kind ?? "none") !== tier.post) {
      post?.dispose();
      post = createPost({ renderer, scene, camera, tier, night: shared.uNight });
      if (post) post.kind = tier.post;
    }
    hdr = Boolean(post);
    setSkyRadiance(hdr, camera);
    post?.resetExposure();
    post?.setExposureCompensation(compensation);
    archiveLinear.value = hdr ? 1 : 0;
    setSourceGain(sourceMaterials, hdr);
    applyMaterialTier(materials, tier);
    dyn.plate.geometry.setDrawRange(0, Math.min(tier.plateParticles, dyn.plate.capacity));
    scene.traverse((child) => {
      if (child.material && !Array.isArray(child.material)) child.material.needsUpdate = true;
    });
    resize();
    syncUltra();
    dirty = true;
  };
  // Ultra draws with High's WebGL settings until Obscura has started, then
  // in its place. Any failure returns to High with an announcement.
  const syncUltra = () => {
    if (tier.engine !== "obscura") {
      const previous = ultra;
      ultra = null;
      if (previous) emit("onUltra", false);
      previous?.dispose();
      return;
    }
    if (ultra) return;
    const instance = createUltra({
      renderer, scene, camera, host, layout, shared,
      shafts: architecture.shafts,
      dust: architecture.dust,
      hooks: {
        avatar: () => avatar?.group ?? null,
        displayReferred: (on) => { archiveLinear.value = on ? 0 : hdr ? 1 : 0; },
        onFailure: (reason, error) => leaveUltra(instance, reason, error),
        lighting: () => ({ indirect: Boolean(volume.uniforms.uIndirect.value), compensation, sunHeight }),
        lens: () => (handCamera?.fStop && mode === "walk"
          ? { focus: handCamera.focus, aperture: apertureRadius(handCamera.fStop, camera.fov) }
          : null),
      },
    });
    ultra = instance;
    instance.resize(Math.max(host.clientWidth, 1), Math.max(host.clientHeight, 1), renderer.getPixelRatio() * ultraScale);
    instance.start().then(() => {
      if (ultra === instance) emit("onUltra", true);
      dirty = true;
      wake();
    }).catch((error) => leaveUltra(instance, "start", error));
  };
  const leaveUltra = (instance, reason, error) => {
    if (ultra !== instance) return;
    ultra = null;
    emit("onUltra", false);
    instance.dispose();
    console.warn(`Ultra could not continue (${reason}); drawing on High.`, error);
    const next = lowerTier(tier.id) ?? "high";
    tier = TIERS[next];
    governor.reset();
    applyTier();
    emit("onTierChange", next, "engine");
    dirty = true;
    wake();
  };
  const sourceMaterials = { ...materials };
  ctx.sources.forEach((material, index) => {
    sourceMaterials["source" + index] = material;
  });

  /* -------------------------------------------------------------- markers */

  const markerTexture = createMarkerTexture();
  const pickables = layout.objects.map((object) => {
    const [cx, cy, cz] = object.hit.c;
    const [sx, sy, sz] = object.hit.s;
    const material = new SpriteMaterial({
      map: markerTexture,
      color: new Color(0xf2fbf7),
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      toneMapped: false,
    });
    const marker = new Sprite(material);
    marker.position.set(...object.anchor);
    marker.scale.setScalar(0.03);
    marker.renderOrder = 20;
    marker.visible = false;
    scene.add(marker);
    return {
      object,
      box: new Box3(new Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2), new Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2)),
      marker,
      opacity: 0,
    };
  });
  const pickById = new Map(pickables.map((entry) => [entry.object.id, entry]));
  const wallBoxes = layout.walls.map(
    (wall) => new Box3(new Vector3(wall.x[0], 0, wall.z[0]), new Vector3(wall.x[1], layout.studio.height, wall.z[1]))
  );

  const projected = new Vector3();
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const hitPoint = new Vector3();

  const castFrom = (x, y, maxDistance) => {
    ndc.set(x, y);
    raycaster.setFromCamera(ndc, camera);
    const origin = raycaster.ray.origin;
    let best = null;
    pickables.forEach((entry) => {
      const hit = raycaster.ray.intersectBox(entry.box, hitPoint);
      if (!hit) return;
      const distance = hit.distanceTo(origin);
      if (distance > maxDistance) return;
      if (!best || distance < best.distance) best = { entry, distance };
    });
    if (!best) return null;
    for (const wall of wallBoxes) {
      const hit = raycaster.ray.intersectBox(wall, hitPoint);
      if (hit && hit.distanceTo(origin) < best.distance - 0.05) return null;
    }
    return best;
  };

  /* --------------------------------------------------------------- camera */

  const { studio } = layout;
  const pose = { x: 0, y: studio.eyeHeight, z: 0, yaw: 0, pitch: 0, fov: 62 };
  // A long lens for the opening shot and for looking at one thing; a wide one
  // for walking. Set by the shape of the window (see resize).
  const fovs = { walk: 62, focus: 54, intro: 40, seat: 37 };
  let currentLens = "intro";
  let narrowFrame = false;
  const focusView = (object) =>
    (camera.aspect < (object.portraitMaxAspect ?? 0.72) && object.portraitView) || object.view;
  const walker = { x: studio.start.x, z: studio.start.z, vx: 0, vz: 0, yaw: studio.start.yaw };
  const input = { forward: 0, strafe: 0, turn: 0, run: false };
  const look = { dx: 0, dy: 0 };
  let mode = "intro";
  let glide = null;
  let focusedId = null;
  let bobPhase = 0;
  let zoneId = null;
  let targetId = null;
  let targetWatcher = null;
  let hoverNdc = null;
  let elapsed = 0;

  const introPose = poseFromView({ eye: studio.intro.eye, look: studio.intro.look });
  const portraitIntro = poseFromView({ eye: [1.28, 1.62, 3.75], look: [1.08, 0.55, -0.52] });
  // On a phone take one step back to fit both ends of the mobile in the
  // first-person frame. This leaves the walking lens and eye height intact.
  const portraitHall = { eye: [0, studio.eyeHeight, 3.95], look: [-0.24, 1.40, -1.62] };
  Object.assign(pose, introPose);

  // The portrait is an optional cut within the opening, with the same rig,
  // book and lights. Frame both shoulders even on a tall phone.
  const sitter = poseFromView({ eye: [1.52, 1.56, 1.88], look: [1.48, 1.55, .34] });
  const halfLength = poseFromView({ eye: [1.22, 1.55, 1.91], look: [1.44, 1.45, .36] });
  let portrait = false;
  let avatar = null;
  let showAvatar = false;
  let mouseLook = false;
  const samplePresence = avatarPresence.createChriswPresence(layout.objects);
  // Short pieces can pass under the camera boom. Taller joinery and walls
  // retract it before the near plane reaches them.
  const lowFurniture = { desk: 1.61, chair: 1.17, sofa: 0.95, "sofa-table": 0.72,
    "reading-table": 1.0, "gallery-bench": 0.65, ottoman: 0.55, armchair: 1.15 };
  const cameraSolids = layout.colliders.map(({ x, z, name }) => new Box3(
    new Vector3(x[0] - 0.14, -0.14, z[0] - 0.14),
    new Vector3(x[1] + 0.14, (lowFurniture[name] ?? studio.height) + 0.14, z[1] + 0.14)
  ));
  const boom = new Ray(), boomHit = new Vector3();
  let cameraOffset = 0;
  const applyCamera = () => {
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
    cameraOffset = 0;
    if (avatar) {
      avatar.group.visible = mode === "intro";
      if (mode === "walk" && showAvatar) {
        const behind = narrowFrame ? 3.05 : 2.91;
        const side = narrowFrame ? 0.39 : 0.48;
        const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
        const flat = behind * Math.cos(pose.pitch);
        boom.origin.copy(camera.position);
        boom.direction.set(flat * sin + side * cos,
          clamp(0.34 - behind * Math.sin(pose.pitch), 0.25 - pose.y, studio.height - 0.25 - pose.y),
          flat * cos - side * sin);
        let length = boom.direction.length();
        boom.direction.normalize();
        for (const solid of cameraSolids) {
          if (solid.containsPoint(boom.origin)) { length = 0; break; }
          if (boom.intersectBox(solid, boomHit)) length = Math.min(length, boomHit.distanceTo(boom.origin));
        }
        // In a tight corner the visitor looks through Chrisw's eyes.
        if (length > 0.92) {
          cameraOffset = length;
          boom.at(length, camera.position);
          camera.rotation.x -= 0.12;
          avatar.group.visible = true;
        }
      }
    }
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  };
  applyCamera();

  // Glide along a list of floor points to a final pose. Reduced motion cuts
  // straight there; the page covers the cut with a short fade.
  const startGlide = (points, final, { onDone, nextMode, lens } = {}) => {
    const route = points.length >= 2 ? points : [{ x: pose.x, z: pose.z }, { x: final.x, z: final.z }];
    const length = pathLength(route);
    const duration = motionReduced ? 0 : glideDuration(length);
    glide = {
      route,
      length,
      duration,
      t: 0,
      from: { y: pose.y, yaw: pose.yaw, pitch: pose.pitch, fov: pose.fov },
      final,
      onDone,
      nextMode,
      lens: fovs[lens ?? nextMode ?? "focus"] ? lens ?? nextMode ?? "focus" : "walk",
      settle: 0,
    };
    mode = "glide";
    dirty = true;
  };

  const finishGlide = () => {
    const { final, onDone, nextMode, lens } = glide;
    glide = null;
    mode = nextMode ?? "focus";
    currentLens = lens;
    Object.assign(pose, { x: final.x, y: final.y, z: final.z, yaw: final.yaw, pitch: final.pitch, fov: fovs[lens] });
    if (mode === "walk") {
      const free = resolveCollisions(pose.x, pose.z, studio.playerRadius, layout.colliders);
      Object.assign(walker, { x: free.x, z: free.z, vx: 0, vz: 0, yaw: pose.yaw });
      pose.x = free.x;
      pose.z = free.z;
      pose.y = studio.eyeHeight;
    }
    applyCamera();
    dirty = true;
    onDone?.();
  };

  const stepGlide = (dt) => {
    const g = glide;
    if (g.duration <= 0) {
      finishGlide();
      return;
    }
    g.t = Math.min(g.t + dt, g.duration);
    const u = easeInOutCubic(g.t / g.duration);
    const point = pointAlong(g.route, u * g.length);
    pose.x = point.x;
    pose.z = point.z;
    pose.y = g.from.y + (g.final.y - g.from.y) * u;
    pose.fov = g.from.fov + (fovs[g.lens] - g.from.fov) * u;
    const toward = smoothstep(0.5, 1, u);
    const travelYaw = point.yaw ?? g.final.yaw;
    const aimYaw = travelYaw + shortestAngle(travelYaw, g.final.yaw) * toward;
    const rate = 5 + 20 * toward;
    pose.yaw += shortestAngle(pose.yaw, aimYaw) * (1 - Math.exp(-rate * dt));
    const aimPitch = -0.05 + (g.final.pitch + 0.05) * toward;
    pose.pitch += (aimPitch - pose.pitch) * (1 - Math.exp(-rate * dt));
    if (g.t >= g.duration) {
      g.settle += dt;
      if (
        g.settle > 0.45 ||
        (Math.abs(shortestAngle(pose.yaw, g.final.yaw)) < 0.003 && Math.abs(pose.pitch - g.final.pitch) < 0.003)
      ) {
        finishGlide();
      }
    }
  };

  const routeTo = (x, z) =>
    findPath({ x: pose.x, z: pose.z }, { x, z }, layout) ?? [{ x: pose.x, z: pose.z }, { x, z }];

  const glideToView = (view, options) => {
    const final = poseFromView(view);
    const route = routeTo(final.x, final.z);
    startGlide(route, final, options);
  };

  /* ------------------------------------------------------------ targeting */

  const playerDistance = (entry) =>
    Math.hypot(entry.object.anchor[0] - pose.x, entry.object.anchor[2] - pose.z);

  const visibleFromWalker = ({ object }) =>
    hasLineOfSight(pose.x, pose.z, object.anchor[0], object.anchor[2], layout.walls);

  const computeTarget = () => {
    if (mode !== "walk") return null;
    if (hoverNdc) {
      const hovered = castFrom(hoverNdc.x, hoverNdc.y, 6 + cameraOffset);
      if (hovered && playerDistance(hovered.entry) <= studio.reach + 1 && visibleFromWalker(hovered.entry)) return hovered.entry.object.id;
    }
    const centre = castFrom(0, 0, studio.reach + 0.8 + cameraOffset);
    if (centre && playerDistance(centre.entry) <= studio.reach + 0.8 &&
        visibleFromWalker(centre.entry)) return centre.entry.object.id;
    // A locked pointer has a precise centre dot. Keep the prompt off
    // neighbouring objects while aiming at the mobile or looking up.
    if (mouseLook) return null;
    let best = null;
    let bestScore = Infinity;
    pickables.forEach((entry) => {
      const distance = playerDistance(entry);
      // An unlisted object responds to a direct look or touch.
      if (entry.object.unlisted || distance > studio.reach) return;
      const yaw = yawToward(pose.x, pose.z, entry.object.anchor[0], entry.object.anchor[2]);
      const angle = Math.abs(shortestAngle(pose.yaw, yaw));
      if (angle > 0.95) return;
      if (!hasLineOfSight(pose.x, pose.z, entry.object.anchor[0], entry.object.anchor[2], layout.colliders)) return;
      const score = distance + angle * 1.6;
      if (score < bestScore) {
        bestScore = score;
        best = entry.object.id;
      }
    });
    return best;
  };

  const updateMarkers = (dt) => {
    pickables.forEach((entry) => {
      let goal = 0;
      if (mode === "walk" && !mouseLook && (!entry.object.unlisted || entry.object.id === targetId)) {
        const distance = playerDistance(entry);
        const range = HIDDEN_KINDS.has(entry.object.kind) ? 2.2 : 4.2;
        if (
          distance < range &&
          hasLineOfSight(pose.x, pose.z, entry.object.anchor[0], entry.object.anchor[2], layout.colliders)
        ) {
          goal = entry.object.id === targetId ? 1 : 0.7 * (1 - distance / range) + 0.2;
        }
      }
      entry.opacity += (goal - entry.opacity) * (motionReduced ? 1 : 1 - Math.exp(-10 * dt));
      const visible = entry.opacity > 0.01;
      entry.marker.visible = visible;
      if (visible) {
        const isTarget = entry.object.id === targetId;
        entry.marker.material.opacity = entry.opacity;
        entry.marker.material.color.set(isTarget ? 0x89f2c2 : 0xf2fbf7);
        const pulse = isTarget && !motionReduced ? 1 + Math.sin(elapsed * 4) * 0.08 : 1;
        entry.marker.scale.setScalar((isTarget ? 0.04 : 0.028) * pulse);
      }
    });
  };

  /* -------------------------------------------------------- instrument state */

  const state = {
    scope: { frequency: 440, shape: "sine", amplitude: 0.8, mode: "time", ratio: 1.5, output: false, phase: 0 },
    scopeDirty: true,
    plate: { frequency: chladniModeAt(480).frequency, drive: false, mode: chladniModeAt(480) },
    synth: { shape: "triangle", attack: 0.02, release: 0.5, brightness: 0.6 },
    held: [],
    synthDirty: true,
    level: 0,
    recordLevel: 0,
    recordPlaying: false,
    recordTime: 0,
    recordAt: 0,
    chord: new Set(),
    patched: false,
    lamp: false,
    controllersUp: false,
  };

  const recordArtifact = practice.channels.find((channel) => channel.artifact.kind === "recording").artifact;
  const pendantLevels = new Map([...pendants.keys()].map((id) => [id, 0.35]));

  /* --------------------------------------------------------------- frame */

  const prevPose = { x: NaN, y: NaN, z: NaN, yaw: NaN, pitch: NaN };
  const screenTimers = { monitor: 0, scope: 0, rack: 0 };
  const near = (x, z, distance) => Math.hypot(pose.x - x, pose.z - z) < distance;
  let monitorNotes = hallNotes.displayVoices(ordered, state.chord);

  const step = (dt) => {
    const ambient = !motionReduced;
    if (ambient) elapsed += dt;
    shared.uTime.value = elapsed;
    lighting.step(dt, motionReduced);
    mobile.step(elapsed, dt, state.chord, motionReduced, shared.uNight.value);
    updatePanels(dt, state.chord, motionReduced);
    lightPrint.step(dt, motionReduced);

    scene.environmentIntensity = roomProbes.count ? 0.72 : 0.2;

    // Camera.
    if (mode === "intro" && portrait) {
      Object.assign(pose, camera.aspect < .72 ? halfLength : sitter);
      pose.fov = clamp(20 / camera.aspect, 25, 54);
    } else if (mode === "intro") {
      const drift = ambient ? elapsed : 0;
      const opening = narrowFrame ? portraitIntro : introPose;
      pose.x = opening.x + Math.sin(drift * 0.08) * 0.048;
      pose.y = opening.y + Math.sin(drift * 0.12) * 0.011;
      pose.z = opening.z - 0.12 * (1 - Math.exp(-drift * 0.08));
      pose.yaw = opening.yaw + Math.sin(drift * 0.068) * 0.016;
      pose.pitch = opening.pitch;
      pose.fov = fovs.intro;
    } else if (mode === "glide") {
      stepGlide(dt);
    } else if (mode === "walk") {
      walker.yaw = pose.yaw - look.dx * LOOK_SENSITIVITY;
      const limit = showAvatar ? 1.25 : PITCH_LIMIT;
      pose.pitch = clamp(pose.pitch - look.dy * LOOK_SENSITIVITY, -limit, limit);
      const steps = Math.max(1, Math.ceil(dt / 0.04));
      for (let index = 0; index < steps; index += 1) {
        Object.assign(walker, stepWalker(walker, input, dt / steps, layout.colliders, { radius: studio.playerRadius }));
      }
      pose.y = studio.eyeHeight;
      if (ambient) {
        const distance = Math.hypot(walker.x - pose.x, walker.z - pose.z);
        const gait = stepGait(bobPhase, distance, Math.hypot(walker.vx, walker.vz));
        bobPhase = gait.phase;
        pose.y += gait.height;
      }
      pose.x = walker.x;
      pose.z = walker.z;
      pose.yaw = walker.yaw;
    }
    const active = input.forward || input.strafe || input.turn || look.dx || look.dy ||
      Math.hypot(walker.vx, walker.vz) > 0.09;
    look.dx = 0;
    look.dy = 0;
    if (avatar) {
      const presence = samplePresence({ mode, x: walker.x, z: walker.z, yaw: pose.yaw,
        dt, active, reduced: motionReduced, showAvatar });
      if (mode === "intro" || (mode === "walk" && showAvatar)) {
        const opening = mode === "intro";
        avatar.pose({ x: opening ? 1.49 : walker.x, z: opening ? 0.22 : walker.z,
          yaw: opening ? -3.35 : pose.yaw, pitch: pose.pitch, vx: opening ? 0 : walker.vx,
          vz: opening ? 0 : walker.vz, dt, time: elapsed, presence, opening,
          reduced: motionReduced, portrait: opening && portrait });
      }
    }
    applyCamera();
    ultra?.setPortrait(mode === "intro" && portrait);
    shared.uBodyVisible.value = avatar?.group.visible && !ultra?.presenting &&
      shadow.sample(avatar.group) ? 1 : 0;

    if (mode !== "intro") {
      const zone = zoneAt(layout.zones, pose.x, pose.z);
      if (zone && zone.id !== zoneId) {
        zoneId = zone.id;
        emit("onZone", zone);
      }
    }

    const nextTarget = computeTarget();
    if (nextTarget !== targetId) {
      dirty = true;
      targetId = nextTarget;
      emit("onTarget", targetId ? pickById.get(targetId).object : null);
    }
    updateMarkers(dt);

    const blend = (rate) => (motionReduced ? 1 : 1 - Math.exp(-rate * dt));

    // Pendants: brighter in the room you are in, brightest in a sounding chord.
    pendants.forEach((pendant, id) => {
      let goal = 0.32 + 0.09 * shared.uNight.value;
      if (id === zoneId) goal += 0.3;
      if (state.chord.has(id)) goal += 0.7;
      if (id === "music") goal += Math.max(state.level, state.recordLevel) * 0.45;
      // The Simulation Room is kept dim, for the projection.
      if (id === "worlds") goal *= 0.55;
      const level = pendantLevels.get(id) + (goal - pendantLevels.get(id)) * blend(4);
      pendantLevels.set(id, level);
      const flicker = ambient ? 1 + Math.sin(elapsed * 7.3 + id.length) * 0.012 : 1;
      pendantLights.get(id).intensity = level * 13 * flicker;
      pendant.material.color.setRGB(1, 0.86, 0.66).multiplyScalar((0.55 + level * 0.9) * (hdr ? HDR_GAIN * 0.7 : 1));
      pendant.glow.material.opacity = (0.12 + level * 0.45) * (hdr ? 0.45 : 1);
    });

    // Chimes swing on a damped spring.
    dyn.chimes.forEach((chime) => {
      if (Math.abs(chime.swing) < 1e-4 && Math.abs(chime.velocity) < 1e-4) return;
      const acceleration = -9 * chime.swing - 1.1 * chime.velocity;
      chime.velocity += acceleration * dt;
      chime.swing += chime.velocity * dt;
      chime.group.rotation.z = motionReduced ? 0 : chime.swing;
    });

    if (dyn.chordPress.step(dt, motionReduced)) dirty = true;

    // The tuning fork shimmers while it rings.
    if (dyn.fork.energy > 0.001) {
      dyn.fork.energy *= Math.exp(-dt * 0.7);
      dyn.fork.prongs.forEach((prong, index) => {
        prong.position.z = (index ? 1 : -1) * (0.012 + (ambient ? Math.sin(elapsed * 90) : 0) * 0.0018 * dyn.fork.energy);
      });
    }

    // Reading lamp, and the thread it reveals.
    const lamp = dyn.lamp;
    lamp.level += (lamp.target - lamp.level) * blend(5);
    lamp.light.intensity = lamp.level * 2.3;
    // A struck note colours the monitor's direct spill and its bounced
    // light on the worktop, return walls and the underside of the mobile.
    const monitor = dyn.monitorLight;
    const weight = blend(8);
    monitor.intensity += ((state.chord.size ? 1.45 : .5) - monitor.intensity) * weight;
    monitor.color.lerp(state.chord.size ? excitedMonitor : idleMonitor, weight);
    volume.update(shared.uNight.value, pendantLevels, lamp.light, monitor);
    lamp.glow.material.opacity = lamp.level * (hdr ? 0.25 : 0.55);
    lamp.shade.emissiveIntensity = lamp.level * (hdr ? 2.6 : 1.2);
    dyn.provenance.threadMaterial.color.setRGB(0.23 + 0.68 * lamp.level, 0.17 + 0.55 * lamp.level, 0.09 + 0.28 * lamp.level);
    dyn.provenance.caption.visible = lamp.level > 0.5;

    // The person's controller, lifted.
    const controllers = dyn.controllers;
    controllers.lift += (controllers.target - controllers.lift) * blend(6);
    controllers.groups[0].position.y = 0.762 + controllers.lift * 0.14;
    controllers.groups[0].rotation.x = -controllers.lift * 0.5;

    // What the room reacts to is computed from what is being played, never
    // from the audio output: held keys through the synth's own envelope, and
    // the recording through its stored loudness curve.
    state.level = followLevel(state.level, state.held.length, dt, state.synth);
    const recordTime = Math.min(recordArtifact.duration, state.recordTime + (state.recordPlaying ? (performance.now() - state.recordAt) / 1000 : 0));
    if (state.recordPlaying) {
      state.recordLevel = envelopeAt(recordArtifact.peaks, recordTime, recordArtifact.duration);
    } else {
      state.recordLevel *= Math.exp(-dt * 4);
    }

    // Synth keys, knobs, speaker cones, meters.
    dyn.keys.forEach((entry) => {
      entry.target = state.held.includes(entry.key.midi) ? 1 : 0;
      entry.press += (entry.target - entry.press) * blend(28);
      entry.pivot.rotation.x = entry.press * 0.065;
    });
    const reactive = Math.max(state.level, state.recordLevel);
    dyn.cones.forEach((cone, index) => {
      const pulse = ambient ? Math.abs(Math.sin(elapsed * (29 + index * 3))) : 0.5;
      cone.position.z = reactive * 0.003 * pulse;
    });
    dyn.vu.forEach((needle, index) => {
      const jitter = ambient ? Math.sin(elapsed * (13 + index * 4)) * 0.06 : 0;
      const goal = -0.75 + clamp(reactive + jitter * reactive, 0, 1) * 1.5;
      needle.rotation.x = needle.rotation.x + (goal - needle.rotation.x) * blend(12);
    });

    // Cue above the edge before lowering the diamond. On stop, clear the
    // grooves before swinging back to the armrest. The audio clock also
    // keeps the platter phase through a stalled frame or a background tab.
    const record = dyn.record;
    const groove = turntable.grooveAt(recordTime);
    const targetYaw = state.recordPlaying ? groove.yaw : turntable.DECK.restYaw;
    const inGroove = state.recordPlaying && Math.abs(record.swivel.rotation.y - targetYaw) < 0.025;
    const lift = inGroove ? 0 : turntable.DECK.raisedPitch;
    if (ambient) {
      record.arm.rotation.x += (lift - record.arm.rotation.x) * blend(12);
      if (state.recordPlaying || record.arm.rotation.x < turntable.DECK.raisedPitch * 0.78) {
        record.swivel.rotation.y += (targetYaw - record.swivel.rotation.y) * blend(7);
      }
      record.disc.rotation.y = groove.rotation;
    } else {
      record.swivel.rotation.y = targetYaw;
      record.arm.rotation.x = state.recordPlaying ? 0 : turntable.DECK.raisedPitch;
    }

    // The R.A.I.N. box blinks its own slow heartbeat.
    dyn.rainLed.material.color.setRGB(0.91, 0.72, 0.37).multiplyScalar(ambient ? 0.35 + 0.65 * (Math.sin(elapsed * 1.6) > 0.6 ? 1 : 0.2) : 1);

    // Archive rings and the archive itself, only when it can be seen.
    if (near(0, -6.4, 15)) {
      if (ambient) {
        dyn.archiveRings.ringA.rotation.z += dt * 0.08;
        dyn.archiveRings.ringB.rotation.z -= dt * 0.05;
      }
      archive.update(ambient ? dt : 0, camera);
    }

    // Screens.
    screenTimers.monitor += dt;
    if (near(0, -0.4, 10) && (screenTimers.monitor > 1 / 12 || dirty)) {
      screenTimers.monitor = 0;
      drawMonitor(dyn.monitor.screen, {
        ...monitorNotes,
        time: elapsed * 1000,
        fonts,
        label: zoneId ? (layout.zones.find((zone) => zone.id === zoneId)?.name ?? "") : "",
      });
    }
    screenTimers.scope += dt;
    if (state.scope.mode === "xy" && ambient) {
      state.scope.phase += dt * 0.04;
      if (near(-9.5, 2.4, 8) && screenTimers.scope > 1 / 20) state.scopeDirty = true;
    }
    if (state.scopeDirty) {
      screenTimers.scope = 0;
      drawScope(dyn.scope.screen, state.scope, fonts);
      state.scopeDirty = false;
    }
    dyn.generatorKnob.rotation.x =
      -2.3 + (Math.log(state.scope.frequency / 40) / Math.log(2000 / 40)) * 4.6;
    screenTimers.rack += dt;
    const rackActive = state.held.length > 0 || state.recordLevel > 0.01 || state.level > 0.01;
    if (near(3, 6.3, 8) && (rackActive || state.rackIdleDirty) && screenTimers.rack > 1 / 20) {
      screenTimers.rack = 0;
      drawRackScope(
        dyn.rackScope.screen,
        {
          frequencies: state.held.map((midi) => instruments.midiToFrequency(midi)),
          shape: state.synth.shape,
          level: state.level,
          recordLevel: state.recordLevel,
          patched: state.patched,
        },
        fonts,
        elapsed * 1000
      );
      state.rackIdleDirty = rackActive;
    }
    if (state.synthDirty) {
      state.synthDirty = false;
      const unit = (value, [min, max]) => Math.log(value / min) / Math.log(max / min);
      drawSynthDisplay(dyn.synthDisplay.screen, {
        shape: state.synth.shape,
        attackUnit: unit(state.synth.attack, SYNTH_LIMITS.attack),
        releaseUnit: unit(state.synth.release, SYNTH_LIMITS.release),
        brightness: state.synth.brightness,
        held: state.held.map((midi) => instruments.midiToName(midi)),
      }, fonts);
      dyn.synthKnobs.forEach((knob) => {
        const value =
          knob.name === "shape"
            ? WAVEFORMS.indexOf(state.synth.shape) / (WAVEFORMS.length - 1)
            : knob.name === "brightness"
              ? state.synth.brightness
              : unit(state.synth[knob.name], SYNTH_LIMITS[knob.name]);
        knob.group.rotation.y = 2.35 - value * 4.7;
      });
    }

    // The resonance plate: grains walk toward the nodal lines while driven.
    const plate = dyn.plate;
    const driving = state.plate.drive || state.patchedDrive;
    const plateMode = state.patchedDrive ? state.patchedMode : state.plate.mode;
    const plateEnergy = state.patchedDrive ? 1 : state.plate.energy ?? 1;
    const count = Math.min(tier.plateParticles, plate.capacity);
    if (driving && near(-6.6, 4.6, 10) && plateMode && plateMode.resonance > 0.02) {
      stepGrains(plate.grains, plateMode, { energy: plateEnergy, count });
      state.plateDirty = true;
    }
    if (state.plateDirty) {
      state.plateDirty = false;
      const mode = plateMode;
      const bounce = driving && ambient && mode ? 0.004 * mode.resonance * plateEnergy : 0;
      for (let index = 0; index < count; index += 1) {
        const gx = plate.grains[index * 2];
        const gy = plate.grains[index * 2 + 1];
        plate.positions[index * 3] = gx * plate.half;
        plate.positions[index * 3 + 1] = bounce ? Math.abs(chladni(mode.m, mode.n, gx, gy)) * bounce * Math.random() : 0;
        plate.positions[index * 3 + 2] = gy * plate.half;
      }
      plate.geometry.attributes.position.needsUpdate = true;
    }

    const moved =
      pose.x !== prevPose.x || pose.y !== prevPose.y || pose.z !== prevPose.z ||
      pose.yaw !== prevPose.yaw || pose.pitch !== prevPose.pitch;
    Object.assign(prevPose, pose);
    return moved;
  };
  state.plateDirty = true;
  state.rackIdleDirty = true;

  /* ----------------------------------------------------------------- loop */

  let webglAvailable = true;
  let visible = !document.hidden;
  let covered = false;
  let frameId = 0;
  let lastTime = 0;
  let accumulated = 0;
  const governor = createFrameGovernor();

  const renderMode = () =>
    resolveStudioMode({ webglAvailable, visible, covered, reducedMotion: motionReduced });

  // Reveal the first furnished frame, with a deadline in case an optional
  // asset stalls. Entry and keyboard input never depend on this timer.
  let revealTimer = 0;
  let revealed = false;
  const reveal = () => {
    window.clearTimeout(revealTimer);
    renderer.domElement.dataset.painted = "true";
    revealed = true;
  };

  // Ultra can need more samples. High can need one frame to prime shadows.
  let converging = false;
  // `wanted`: something changed, or the room is drawn continuously (false
  // when only a converging picture asks for the frame).
  const render = (dt = 0, wanted = true) => {
    try {
      // Reduced motion and frames on demand expose at once; a living room
      // adapts like an eye.
      converging = false;
      if (ultra?.presenting) converging = ultra.render(dt, renderMode() !== "continuous", wanted);
      else if (post) {
        const instant = renderMode() !== "continuous";
        const closeUp = mode === "intro" && portrait;
        if (tier.id === "high" && surfacesReady && !closeUp && !isMobile) {
          // A tier change rebuilds the static shadows. Draw the main view
          // with all casters first, then sample those maps in the mirror.
          if (sun.shadow.needsUpdate || dyn.keyLight.shadow.needsUpdate) converging = true;
          else reflection.update(renderer, scene, camera, elapsed, instant || !dt);
        } else {
          reflection.uniforms.uReflectionReady.value = 0;
        }
        const movingView = dt > 0 && !handCamera && (mode === "walk" || mode === "glide");
        post.render(instant, closeUp ? 1.50 : 0, movingView);
      } else {
        renderer.toneMappingExposure = exposure.fixedExposure(shared.uNight.value) * 2 ** compensation;
        renderer.render(scene, camera);
      }
      if (!revealed) {
        if (surfacesReady && avatar) reveal();
        else if (!revealTimer) revealTimer = window.setTimeout(reveal, 2400);
      }
    } catch (error) {
      fail("render", error);
    }
  };

  const loop = (now) => {
    frameId = 0;
    const current = renderMode();
    if (current === "paused" || current === "fallback") {
      lastTime = 0;
      return;
    }
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 1 / 60;
    lastTime = now;
    accumulated += dt;
    if (tier.frameInterval && accumulated < tier.frameInterval - 0.002) {
      frameId = window.requestAnimationFrame(loop);
      return;
    }
    // A slow machine still walks and glides in real time: up to a quarter
    // second per frame is honoured, and walking sub-steps it below.
    const delta = Math.min(accumulated, 0.25);
    accumulated = 0;

    const moved = step(delta);
    const animating =
      mode === "glide" || input.forward || input.strafe || input.turn ||
      Math.hypot(walker.vx, walker.vz) > 0.001 ||
      state.level > 0.002 || state.recordPlaying || state.plate.drive || state.patchedDrive;
    if (current === "continuous" || moved || dirty || animating || converging) {
      if (moved || dirty) targetWatcher?.();
      render(delta, current === "continuous" || moved || dirty || animating);
      dirty = false;
      // A long exposure paces itself (lib/obscura/filmPlan.js): its frames
      // say nothing about how the studio walks.
      if (current === "continuous" && (autoQuality || ultra) && !ultra?.filming) {
        const verdict = governor.sample(delta * 1000);
        const scale = verdict === "down" && ultra?.presenting ? nextUltraScale(ultraScale) : null;
        if (scale) {
          ultraScale = scale;
          governor.reset();
          resize();
        } else if (verdict === "down" && autoQuality) {
          const next = lowerTier(tier.id);
          if (next) {
            tier = TIERS[next];
            applyTier();
            emit("onTierChange", next, "auto");
          }
        }
      }
    }
    // In a still scene wait for an input, asset or instrument change. There
    // is no need to pose the rig or redraw a screen into an unused canvas.
    if (current === "continuous" || animating || converging) wake();
    else lastTime = 0;
  };

  const wake = () => {
    if (!frameId && webglAvailable) frameId = window.requestAnimationFrame(loop);
  };

  function fail(reason, error) {
    if (!webglAvailable) return;
    webglAvailable = false;
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    if (error) console.warn(`Studio ${reason} failed.`, error);
    emit("onFailure", reason);
  }

  const onContextLost = (event) => {
    event.preventDefault();
    fail("context");
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);

  const onVisibility = () => {
    visible = !document.hidden;
    lastTime = 0;
    if (visible) {
      dirty = true;
      wake();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  // Space taken by an open panel. The camera's optical centre moves into the
  // part of the room that is still visible, so the object in use stays in view.
  const inset = { right: 0, bottom: 0 };

  function resize() {
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    const object = pickById.get(focusedId)?.object;
    const previousView = object && focusView(object);
    camera.aspect = width / height;
    const portrait = width < height;
    narrowFrame = camera.aspect < 0.72;
    if (object && previousView !== focusView(object) &&
        (glide?.lens === "focus" || (mode === "focus" && currentLens === "focus"))) {
      const final = poseFromView(focusView(object));
      if (glide) {
        glide.final = final;
        glide.route[glide.route.length - 1] = { x: final.x, z: final.z };
        glide.length = pathLength(glide.route);
      } else {
        Object.assign(pose, final);
        applyCamera();
      }
    }
    fovs.walk = portrait ? 72 : isMobile ? 66 : 62;
    fovs.focus = fovs.walk - 8;
    // Keep at least 32 degrees across the lake on a portrait screen.
    fovs.seat = clamp(2 * Math.atan(.285 / camera.aspect) * 180 / Math.PI, 37, 80);
    fovs.intro = narrowFrame ? 65 : Math.min(66, Math.max(44, 60 / camera.aspect));
    if (!glide) pose.fov = handCamera ? fieldOfView(handCamera.focalLength) : fovs[currentLens] ?? fovs.walk;
    camera.fov = pose.fov;
    const right = Math.min(inset.right, width * 0.6);
    const bottom = Math.min(inset.bottom, height * 0.7);
    // Shift the subject to the middle of the uncovered area at the same scale.
    if (right || bottom) camera.setViewOffset(width, height, right / 2, bottom / 2, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    post?.setSize(width, height, renderer.getPixelRatio());
    ultra?.resize(width, height, renderer.getPixelRatio() * ultraScale);
    dirty = true;
    wake();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);

  applyTier();
  loadChrisw().then((loaded) => {
    if (!webglAvailable) { loaded.dispose(); return; }
    avatar = loaded;
    avatar.group.userData.noProbe = true;
    tintDaylight(avatar.group, shared, roomProbes.uniforms, volume.uniforms);
    includeInReflection(avatar.group);
    scene.add(avatar.group);
    emit("onAvatarReady");
    dirty = true;
    wake();
  }).catch((error) => console.warn("Chrisw could not load. Walking in first person.", error));

  // Compile every shader before the first frame the visitor sees, so the
  // first turn of the head does not stutter.
  try {
    renderer.compile(scene, camera);
  } catch {
    // compile is an optimisation; rendering will compile lazily.
  }
  wake();

  /* ------------------------------------------------------------------ API */

  const objectById = (id) => pickById.get(id)?.object ?? null;

  const api = {
    get mode() {
      return mode;
    },
    getPose: () => ({ ...pose, zone: zoneId }),
    getTarget: () => (targetId ? objectById(targetId) : null),
    watchTarget(listener) {
      targetWatcher = listener;
      listener();
      return () => { if (targetWatcher === listener) targetWatcher = null; };
    },

    // The hand camera. Null puts it away. Focal length works on every tier;
    // the aperture needs Ultra, which integrates it (lib/obscura/shaders/film.js).
    setHandCamera(next) {
      const wasOpen = Boolean(handCamera);
      handCamera = next ? { focalLength: 35, fStop: 0, focus: 3, ...handCamera, ...next } : null;
      if (wasOpen || handCamera) resize();
      return handCamera;
    },
    // Metres to what is at a point of the picture (-1 to 1), measured along
    // the lens's axis, as a camera focuses.
    distanceAt(x, y) {
      raycaster.setFromCamera(ndc.set(x, y), camera);
      raycaster.near = camera.near;
      raycaster.far = FAR_FOCUS * 2;
      const seen = raycaster.intersectObjects(scene.children, true).find(({ object }) => {
        for (let o = object; o; o = o.parent) if (!o.visible) return false;
        const material = Array.isArray(object.material) ? object.material[0] : object.material;
        return object.isMesh && !material?.transparent;
      });
      const axis = camera.getWorldDirection(hitPoint);
      return clamp(seen ? seen.distance * raycaster.ray.direction.dot(axis) : FAR_FOCUS, NEAR_FOCUS, FAR_FOCUS);
    },
    // How far the long exposure has got: { samples, of }, or null when the
    // tier has none or the room is still on its first frames.
    getExposureProgress() {
      const film = ultra?.presenting ? ultra.engine?.lastFrame?.film : null;
      return film ? { samples: film.open ? Math.floor(film.samples) : 0, of: film.of } : null;
    },
    // The picture as it stands, as a PNG blob.
    async photograph() {
      if (ultra?.presenting) return ultra.photograph();
      dirty = false;
      render(0, true);
      return new Promise((resolve, reject) => renderer.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture."))), "image/png"));
    },

    getLighting() {
      return { hdr, indirect: Boolean(volume.uniforms.uIndirect.value), compensation, sun: ultra?.active ? ultra.sun : null };
    },
    setExposureCompensation(value) {
      compensation = exposure.compensationEV(value);
      post?.setExposureCompensation(compensation);
      dirty = true;
      wake();
    },
    // Ultra only: the other tiers' daylight is baked for one afternoon.
    setSunHeight(degrees) {
      sunHeight = Number.isFinite(degrees) ? Math.min(SUN_RANGE.highest, Math.max(SUN_RANGE.lowest, degrees)) : null;
      dirty = true;
      wake();
    },
    setIndirect(enabled) {
      volume.uniforms.uIndirect.value = enabled ? 1 : 0;
      dirty = true;
      wake();
    },
    setNight(enabled) {
      lighting.setNight(enabled);
      dirty = true;
      wake();
    },
    setPortrait(value) {
      portrait = Boolean(value && avatar && mode === "intro");
      post?.resetExposure();
      dirty = true;
      wake();
    },
    setAvatarView(value) {
      showAvatar = value;
      dirty = true;
      wake();
    },
    setMouseLook(value) {
      mouseLook = value;
      hoverNdc = null;
      dirty = true;
      wake();
    },
    setInput(next) {
      Object.assign(input, next);
      if (next.forward || next.strafe || next.turn) wake();
    },
    look(dx, dy) {
      if (mode !== "walk") return;
      look.dx += dx;
      look.dy += dy;
      wake();
    },
    hover(x, y) {
      hoverNdc = x === null ? null : { x, y };
      wake();
    },
    mobilePosition: mobile.position,
    pickMobile(x, y) {
      if (mode !== "walk" || zoneId !== "hall") return null;
      ndc.set(x, y);
      raycaster.setFromCamera(ndc, camera);
      return mobile.pick(raycaster, camera, host.clientWidth, host.clientHeight, ndc);
    },
    // What is under a point on the canvas, if anything a visitor could use.
    pick(x, y) {
      const hit = castFrom(x, y, 14 + cameraOffset);
      if (!hit) return null;
      if (cameraOffset && (!visibleFromWalker(hit.entry) || playerDistance(hit.entry) > 14)) return null;
      return hit.entry.object;
    },

    enter() {
      return new Promise((resolve) => {
        const start = narrowFrame ? poseFromView(portraitHall) : { ...studio.start, y: studio.eyeHeight, pitch: -0.04 };
        startGlide(routeTo(start.x, start.z), start, { nextMode: "walk", onDone: resolve });
        wake();
      });
    },

    focus(id, { seated = false } = {}) {
      const object = objectById(id);
      if (!object) return Promise.resolve(false);
      return new Promise((resolve) => {
        focusedId = id;
        const seat = seated && object.seatView;
        const final = poseFromView(seat || focusView(object));
        const route = routeTo(object.stand[0], object.stand[1]);
        route.push({ x: final.x, z: final.z });
        startGlide(route, final, {
          nextMode: "focus",
          lens: seat ? "seat" : "focus",
          onDone: () => {
            emit("onArrive", id);
            resolve(true);
          },
        });
        wake();
      });
    },

    // Back on your feet in front of the thing you were using, facing it.
    release() {
      return new Promise((resolve) => {
        const object = focusedId ? objectById(focusedId) : null;
        focusedId = null;
        const [sx, sz] = object ? object.stand : [pose.x, pose.z];
        const free = resolveCollisions(sx, sz, studio.playerRadius, layout.colliders);
        const yaw = object ? yawToward(free.x, free.z, object.anchor[0], object.anchor[2]) : pose.yaw;
        const pitch = object
          ? clamp(Math.atan2(object.anchor[1] - studio.eyeHeight, Math.hypot(object.anchor[0] - free.x, object.anchor[2] - free.z)) * 0.6, -0.5, 0.3)
          : 0;
        startGlide(
          [{ x: pose.x, z: pose.z }, { x: free.x, z: free.z }],
          { x: free.x, y: studio.eyeHeight, z: free.z, yaw, pitch },
          { nextMode: "walk", onDone: resolve }
        );
        wake();
      });
    },

    goto(zone) {
      const target = layout.zones.find((entry) => entry.id === zone);
      if (!target) return Promise.resolve(false);
      return new Promise((resolve) => {
        focusedId = null;
        const portrait = zone === "hall" ? portraitHall : target.portraitView;
        const view = narrowFrame && portrait ? portrait : target.view;
        glideToView(view, { nextMode: "walk", onDone: () => resolve(true) });
        wake();
      });
    },

    view(view) {
      return new Promise((resolve) => {
        glideToView(view, { nextMode: "focus", lens: "walk", onDone: () => resolve(true) });
        wake();
      });
    },

    // Leave whatever mode the camera is in and stand where it is.
    stand() {
      glide = null;
      focusedId = null;
      const free = resolveCollisions(pose.x, pose.z, studio.playerRadius, layout.colliders);
      Object.assign(walker, { x: free.x, z: free.z, vx: 0, vz: 0, yaw: pose.yaw });
      pose.y = studio.eyeHeight;
      mode = "walk";
      currentLens = "walk";
      pose.fov = fovs.walk;
      dirty = true;
      wake();
    },

    setInset({ right = 0, bottom = 0 } = {}) {
      if (inset.right === right && inset.bottom === bottom) return;
      inset.right = right;
      inset.bottom = bottom;
      resize();
    },

    setCovered(value) {
      covered = Boolean(value);
      lastTime = 0;
      dirty = true;
      wake();
    },
    setReducedMotion(value) {
      motionReduced = Boolean(value);
      dirty = true;
      wake();
    },
    getTier: () => tier.id,
    setTier(id, { manual = true } = {}) {
      if (!TIERS[id]) return;
      if (manual) autoQuality = false;
      if (tier.id === id) return;
      tier = TIERS[id];
      governor.reset();
      applyTier();
    },
    setAutoQuality(value) {
      autoQuality = Boolean(value);
      governor.reset();
    },

    /* instruments */
    setScope(next) {
      Object.assign(state.scope, next);
      state.scopeDirty = true;
      dirty = true;
      wake();
    },
    setPlate({ frequency, drive, energy }) {
      if (Number.isFinite(frequency)) {
        state.plate.frequency = frequency;
        state.plate.mode = chladniModeAt(frequency);
      }
      if (drive !== undefined) state.plate.drive = Boolean(drive);
      if (Number.isFinite(energy)) state.plate.energy = Math.max(0, Math.min(1, energy));
      state.plateDirty = true;
      dirty = true;
      wake();
    },
    setSculpture(id, state) {
      dyn.sculptures(id, state);
      dirty = true;
      wake();
    },
    scatterPlate() {
      const grains = dyn.plate.grains;
      for (let index = 0; index < grains.length; index += 1) grains[index] = Math.random() * 2 - 1;
      state.plateDirty = true;
      dirty = true;
      wake();
    },
    setSynth({ params, held }) {
      if (params) {
        Object.assign(state.synth, params);
        state.synthDirty = true;
      }
      if (held) {
        state.held = held;
        state.synthDirty = true;
        // Patched, the synthesizer drives the plate: its lowest note, carried
        // up by octaves into the plate's range.
        if (state.patched && held.length) {
          let frequency = instruments.midiToFrequency(Math.min(...held));
          while (frequency < instruments.CHLADNI_RANGE[0]) frequency *= 2;
          state.patchedMode = chladniModeAt(frequency);
          state.patchedDrive = true;
        } else {
          state.patchedDrive = false;
        }
        state.plateDirty = true;
      }
      dirty = true;
      wake();
    },
    setRecord({ playing, time }) {
      if (playing !== undefined) state.recordPlaying = Boolean(playing);
      if (Number.isFinite(time)) {
        state.recordTime = time;
        state.recordAt = performance.now();
      }
      dirty = true;
      wake();
    },
    setChord(channelIds) {
      state.chord = new Set(channelIds || []);
      monitorNotes = hallNotes.displayVoices(ordered, state.chord);
      if (state.chord.size) {
        const active = ordered.filter(voice => state.chord.has(voice.id));
        excitedMonitor.setRGB(0, 0, 0);
        for (const voice of active) excitedMonitor.add(voice.spill);
        excitedMonitor.multiplyScalar(1 / Math.max(active.length, 1));
      }
      lightPrint.expose([...state.chord]);
      dirty = true;
      wake();
    },
    setPrint(channelIds, animate) {
      dyn.chordPress.start(channelIds, animate && !motionReduced);
      dirty = true;
      wake();
    },
    strikeChimes(channelIds) {
      const ids = new Set(channelIds);
      mobile.strike(ids);
      dyn.chimes.forEach((chime, index) => {
        if (ids.has(chime.channel)) chime.velocity = 0.9 + index * 0.05;
      });
      dirty = true;
      wake();
    },
    strikeFork() {
      dyn.fork.energy = 1;
      dirty = true;
      wake();
    },
    setLamp(on) {
      state.lamp = Boolean(on);
      dyn.lamp.target = on ? 1 : 0;
      dirty = true;
      wake();
    },
    setPatched(on) {
      state.patched = Boolean(on);
      dyn.patch.loose.visible = !on;
      dyn.patch.plugged.visible = Boolean(on);
      state.rackIdleDirty = true;
      dirty = true;
      wake();
    },
    setControllers(up) {
      dyn.controllers.target = up ? 1 : 0;
      dirty = true;
      wake();
    },
    setArchiveModel(index) {
      const model = archiveModels[index];
      if (!model) return;
      archive.setIndexModel(model);
      linearizeArchive();
      archive.ingestPulse();
      dirty = true;
      wake();
    },
    archivePulse() {
      archive.ingestPulse();
      dirty = true;
      wake();
    },

    // Where the thing in reach is on the canvas, in CSS pixels, so the prompt
    // can sit on it.
    projectTarget() {
      if (!targetId || mode !== "walk") return null;
      const [x, y, z] = pickById.get(targetId).object.anchor;
      projected.set(x, y, z).project(camera);
      if (projected.z > 1) return null;
      return {
        overShoulder: cameraOffset > 0,
        x: ((projected.x + 1) / 2) * host.clientWidth,
        y: ((1 - projected.y) / 2) * host.clientHeight,
        width: host.clientWidth,
        height: host.clientHeight,
      };
    },

    // The screen rectangle the thing in reach occupies, in CSS pixels, for the
    // inspect brackets that frame it. Null when it is behind the camera.
    projectTargetBox() {
      if (!targetId || mode !== "walk") return null;
      const { box } = pickById.get(targetId);
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (let corner = 0; corner < 8; corner += 1) {
        projected.set(
          corner & 1 ? box.max.x : box.min.x,
          corner & 2 ? box.max.y : box.min.y,
          corner & 4 ? box.max.z : box.min.z
        ).project(camera);
        if (projected.z > 1) return null;
        const x = ((projected.x + 1) / 2) * host.clientWidth;
        const y = ((1 - projected.y) / 2) * host.clientHeight;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return { left, top, right, bottom, width: host.clientWidth, height: host.clientHeight };
    },

    // Where an object's screen is on the page, for the desktop to grow from.
    getScreenRect(id) {
      if (id !== "computer") return null;
      const bounds = renderer.domElement.getBoundingClientRect();
      const corners = [
        [-0.485, 1.553, -0.489],
        [0.485, 1.553, -0.489],
        [-0.485, 0.987, -0.489],
        [0.485, 0.987, -0.489],
      ].map(([x, y, z]) => new Vector3(x, y, z).project(camera));
      const xs = corners.map((corner) => bounds.left + ((corner.x + 1) / 2) * bounds.width);
      const ys = corners.map((corner) => bounds.top + ((1 - corner.y) / 2) * bounds.height);
      return {
        left: Math.min(...xs),
        top: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
    },

    // Redraw every printed label once the site's own typefaces have loaded.
    refreshLabels(nextFonts) {
      Object.assign(fonts, nextFonts);
      ctx.labels.forEach((texture) => texture.userData?.redraw?.(fonts));
      state.scopeDirty = true;
      state.synthDirty = true;
      state.rackIdleDirty = true;
      dirty = true;
      wake();
    },

    // For browser checks: the scene's internals, read-only by convention.
    debug: () => ({
      gi: { updates: volume.updates, ...api.getLighting() },
      night: shared.uNight.value, scene, camera, renderer, contactSurfaces,
      sun, hemi, pendantLights, state, tier: tier.id, post: post?.kind ?? "none",
      probe: surfacesReady, probes: { probes: roomProbes.count }, surfaceLight: surfaceLight.ready,
      pmrem, reflectionUniforms: roomProbes.uniforms,
      planar: { active: !!reflection.uniforms.uReflectionReady.value, captures: reflection.captures },
      skyHDR: !!architecture.sky.material.uniforms.uSkyReady.value,
      readExposure: () => post?.readExposure(),
      lamp: dyn.lamp.light,
      ultra: ultra ? { active: ultra.active, settled: ultra.settled, stats: ultra.engine?.stats() ?? null, engine: ultra.engine, capture: ultra.capture, probeStats: (near) => ultra.engine?.probeStats(near) ?? null } : null,
    }),

    renderNow() {
      dirty = true;
      wake();
    },

    dispose() {
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
      webglAvailable = false;
      window.clearTimeout(revealTimer);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      ultra?.dispose();
      ultra = null;
      avatar?.dispose();
      archive.dispose();
      post?.dispose();
      reflection.dispose();
      disposeTree(scene);
      glowTexture.dispose();
      markerTexture.dispose();
      ctx.washTexture.dispose();
      surfaces.dispose();
      floorContact.dispose();
      surfaceLight.dispose();
      volume.dispose();
      environmentTarget?.dispose();
      pmrem?.dispose();
      images.forEach((texture) => texture.dispose());
      renderer.dispose();
      renderer.forceContextLoss?.();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    },
  };

  return api;
}

export default createStudio;
