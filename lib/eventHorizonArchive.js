/**
 * The Event Horizon Archive.
 *
 * The hero stage renders one sentence: every signal this studio has ever made
 * is pulled inward, quantised, and written onto the surface of a black hole.
 * Each layer carries a clause of it, so nothing here is geometry for its own
 * sake:
 *
 *   hole           the archive itself, as light really leaves a black hole:
 *                  the disk, the arch and the photon ring are one disk seen
 *                  along bent paths (blackHole/hole.js), and Effekseer moves
 *                  its gas (blackHole/gas.js)
 *   lattice        the spacetime well the signal falls through
 *   streams        information on its way in, stretched by the fall
 *   index          the visitor-swappable model, caged and being written
 *
 * The scene owns no DOM, no loop, and no listeners. It exposes a small API the
 * React shell drives, so the runtime contract (paused offscreen, static under
 * reduced motion, capped pixel ratio) stays in one place.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Float32BufferAttribute,
  Frustum,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TetrahedronGeometry,
  Vector3,
} from "three";
import disk from "./blackHole/disk.json";
import geodesic from "./blackHole/geodesic";
import { createGas } from "./blackHole/gas";
import { createHole } from "./blackHole/hole";

const MINT = new Color(0x8cf0c6);
const AMBER = new Color(0xe4b65c);
const PAPER = new Color(0xedf9f4);

const LATTICE_INNER = 2.5;
// Far enough for the well to flatten out, close enough that its outer rings
// never sweep across the frame as huge soft ellipses.
const LATTICE_OUTER = 8;
const WELL_DEPTH = 3.6;
const INDEX_ORBIT = 2.8;
const INDEX_HEIGHT = 1.9;
// World radius the camera must always frame, whatever the panel's aspect is.
const FRAME_RADIUS = 4.6;
const CAMERA_FOV = 36;
// The gas takes a moment to load. The disk turns into it rather than jumping.
const GAS_ARRIVAL_SECONDS = 1.4;
// Drawing the gas is expensive. It keeps to its orbits,
// so between drawings the shader can carry the last one round. A clump falling
// in keeps to nothing, and is drawn as it goes.
const GAS_REDRAW_SECONDS = 0.12;
// On a slow machine that is only a frame or two, which would save it nothing.
const GAS_REDRAW_FRAMES = 6;
const FLARE_SECONDS = 3.2;

// Shared by every shader in the scene so colour, noise, and highlight rolloff
// stay identical across layers instead of drifting per material.
const PRELUDE = `
  const float PI = 3.141592653589793;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  // Highlights roll off to white instead of clipping into flat plates.
  vec3 shoulder(vec3 c) {
    return 1.0 - exp(-c);
  }
`;

// These layers are painted in screen colour. A pipeline that works in linear
// light, and turns it into screen colour once at the end, asks for that instead.
const EMIT = `
  uniform float uLinearOutput;
  vec4 emit(vec3 color, float alpha) {
    return vec4(mix(color, pow(max(color, vec3(0.0)), vec3(2.2)) * 1.7, uLinearOutput), alpha);
  }
`;

const shellGeometries = {
  tetra: (radius) => new TetrahedronGeometry(radius),
  octa: (radius) => new OctahedronGeometry(radius),
  cube: (radius) => new BoxGeometry(radius * 1.16, radius * 1.16, radius * 1.16),
  icosa: (radius) => new IcosahedronGeometry(radius),
};

const disposeObject = (object) => {
  const geometries = new Set();
  const materials = new Set();

  object.traverse((child) => {
    if (child.geometry) geometries.add(child.geometry);
    if (Array.isArray(child.material)) {
      child.material.forEach((material) => materials.add(material));
    } else if (child.material) {
      materials.add(child.material);
    }
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
};

/* ------------------------------------------------------------------ layers */

// Flamm's funnel drawn as a polar wireframe: log-spaced rings plus spokes, so
// the well reads as geometry rather than as a gradient.
const createSpacetimeLattice = (detail, shared) => {
  const rings = detail.latticeRings;
  const spokes = detail.latticeSpokes;
  const segments = detail.latticeSegments;
  const radiusAt = (index) =>
    LATTICE_INNER *
    Math.pow(LATTICE_OUTER / LATTICE_INNER, index / (rings - 1));

  const positions = [];
  const radii = [];

  const push = (angle, radius) => {
    positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    radii.push(radius);
  };

  for (let ring = 0; ring < rings; ring += 1) {
    const radius = radiusAt(ring);
    for (let step = 0; step < segments; step += 1) {
      push((step / segments) * Math.PI * 2, radius);
      push(((step + 1) / segments) * Math.PI * 2, radius);
    }
  }

  for (let spoke = 0; spoke < spokes; spoke += 1) {
    const angle = (spoke / spokes) * Math.PI * 2;
    for (let ring = 0; ring < rings - 1; ring += 1) {
      push(angle, radiusAt(ring));
      push(angle, radiusAt(ring + 1));
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aRadius", new Float32BufferAttribute(radii, 1));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uLinearOutput: shared.uLinearOutput,
      uIntensity: shared.uIntensity,
      uRipple: shared.uRipple,
      uInner: { value: LATTICE_INNER },
      uOuter: { value: LATTICE_OUTER },
      uDepth: { value: WELL_DEPTH },
      uMint: { value: MINT },
      uAmber: { value: AMBER },
      uPaper: { value: PAPER },
    },
    vertexShader: `
      ${PRELUDE}
      attribute float aRadius;
      uniform float uTime;
      uniform float uDepth;
      uniform float uInner;
      uniform float uRipple;
      varying float vRadius;

      void main() {
        vRadius = aRadius;
        // The well: deepest at the throat, asymptotically flat far out.
        float well = -uDepth * pow(uInner / max(aRadius, uInner), 0.85);
        float breathe = sin(aRadius * 0.8 - uTime * 1.9) * exp(-aRadius * 0.1);
        float ripple =
          uRipple * sin(aRadius * 1.7 - uTime * 6.5) * exp(-(aRadius - uInner) * 0.1);
        vec3 displaced = vec3(position.x, well + breathe * 0.06 + ripple * 0.7, position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      ${PRELUDE}
      ${EMIT}
      uniform float uTime;
      uniform float uIntensity;
      uniform float uRipple;
      uniform float uInner;
      uniform float uOuter;
      uniform vec3 uMint;
      uniform vec3 uAmber;
      uniform vec3 uPaper;
      varying float vRadius;

      void main() {
        float near = smoothstep(uInner * 0.98, uInner * 1.3, vRadius);
        float far = (1.0 - smoothstep(uOuter * 0.58, uOuter * 0.88, vRadius));
        float fade = near * far;
        vec3 color = mix(uAmber, uMint, smoothstep(uInner, uInner * 3.4, vRadius));
        float wave = 0.5 + 0.5 * sin(vRadius * 1.7 - uTime * 6.5);
        color += uPaper * wave * uRipple * 0.9;
        float alpha = fade * (0.032 + 0.07 * uIntensity + 0.42 * uRipple * wave);
        gl_FragColor = emit(shoulder(color), alpha);
      }
    `,
  });

  const lattice = new LineSegments(geometry, material);
  lattice.renderOrder = 1;
  lattice.frustumCulled = false;
  return lattice;
};

// Filaments of information on the way in. All motion lives in the vertex
// shader, so the CPU cost of the infall is one uniform write per frame.
const createInfallStreams = (detail, shared) => {
  const filaments = detail.streamFilaments;
  const perFilament = detail.streamLength;
  const count = filaments * perFilament;

  const seeds = new Float32Array(count);
  const angles = new Float32Array(count);
  const radii = new Float32Array(count);
  const heights = new Float32Array(count);
  const speeds = new Float32Array(count);
  const tints = new Float32Array(count);

  // Spawned just inside the framed radius: a filament that starts off-camera
  // spends its whole descent invisible and only flickers at the very end.
  for (let filament = 0; filament < filaments; filament += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 3.4;
    const height = (Math.random() - 0.5) * 4.4;
    const speed = 0.03 + Math.random() * 0.034;
    const tint = Math.random();

    for (let step = 0; step < perFilament; step += 1) {
      const index = filament * perFilament + step;
      seeds[index] = step / perFilament + Math.random() * 0.004;
      angles[index] = angle + (Math.random() - 0.5) * 0.34;
      radii[index] = radius + (Math.random() - 0.5) * 1.1;
      heights[index] = height + (Math.random() - 0.5) * 0.8;
      speeds[index] = speed;
      tints[index] = tint;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(count * 3), 3)
  );
  geometry.setAttribute("aSeed", new Float32BufferAttribute(seeds, 1));
  geometry.setAttribute("aAngle", new Float32BufferAttribute(angles, 1));
  geometry.setAttribute("aRadius", new Float32BufferAttribute(radii, 1));
  geometry.setAttribute("aHeight", new Float32BufferAttribute(heights, 1));
  geometry.setAttribute("aSpeed", new Float32BufferAttribute(speeds, 1));
  geometry.setAttribute("aTint", new Float32BufferAttribute(tints, 1));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uLinearOutput: shared.uLinearOutput,
      uIntensity: shared.uIntensity,
      uIngest: shared.uIngest,
      uPixelRatio: shared.uPixelRatio,
      uTarget: { value: disk.outerRadius * 0.62 },
      uRim: { value: disk.outerRadius },
      uMint: { value: MINT },
      uAmber: { value: AMBER },
      uPaper: { value: PAPER },
    },
    vertexShader: `
      ${PRELUDE}
      attribute float aSeed;
      attribute float aAngle;
      attribute float aRadius;
      attribute float aHeight;
      attribute float aSpeed;
      attribute float aTint;
      uniform float uTime;
      uniform float uIngest;
      uniform float uPixelRatio;
      uniform float uTarget;
      uniform float uRim;
      varying float vLife;
      varying float vFree;
      varying float vTint;

      void main() {
        float life = fract(aSeed + uTime * aSpeed * (1.0 + uIngest * 0.9));
        // Free fall: slow drift far out, then a hard plunge at the end.
        float fall = pow(life, 1.6);
        float radius = mix(aRadius, uTarget, fall);
        // Angular momentum: the winding tightens as the radius collapses.
        // The same way round as the disk it is about to join.
        float angle = aAngle + (life * 2.2 + pow(life, 3.0) * 11.0);
        float flatten = 1.0 - smoothstep(0.05, 0.92, life);
        vec3 traced = vec3(cos(angle) * radius, aHeight * flatten, sin(angle) * radius);

        vLife = life;
        // Once over the disk it is part of the disk, and the gas takes over.
        vFree = smoothstep(uRim * 0.8, uRim * 1.1, radius);
        vTint = aTint;
        vec4 mv = modelViewMatrix * vec4(traced, 1.0);
        gl_Position = projectionMatrix * mv;
        // A model of the archive has grains to match.
        float scale = length(modelViewMatrix[0].xyz);
        gl_PointSize = max((10.0 + 26.0 * pow(life, 2.0)) * scale / max(-mv.z, 0.001), 1.0) * uPixelRatio;
      }
    `,
    fragmentShader: `
      ${PRELUDE}
      ${EMIT}
      uniform float uIntensity;
      uniform float uIngest;
      uniform vec3 uMint;
      uniform vec3 uAmber;
      uniform vec3 uPaper;
      varying float vLife;
      varying float vFree;
      varying float vTint;

      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float falloff = exp(-dot(d, d) * 17.0);
        float enter = smoothstep(0.0, 0.08, vLife);
        // Blueshift on the way down: cool amber out there, paper-white at the edge.
        vec3 color = mix(mix(uAmber, uMint, vTint), uPaper, pow(vLife, 2.4));
        float energy = (0.35 + 1.5 * pow(vLife, 2.0)) * (1.0 + 0.6 * uIntensity + uIngest);
        gl_FragColor = emit(shoulder(color * energy), falloff * enter * vFree * (0.32 + 0.35 * uIngest));
      }
    `,
  });

  const streams = new Points(geometry, material);
  streams.renderOrder = 4;
  streams.frustumCulled = false;
  return streams;
};

// The visitor's model, caged and tethered: the thing currently being written.
const createIndexConstellation = (model, shared) => {
  const group = new Group();
  const primary = new Color(model.primary);
  const secondary = new Color(model.secondary);
  const nodes = model.nodes.map(([x, y, z]) => new Vector3(x, y, z));
  const scale = 1.5;

  const nodeGeometry = new OctahedronGeometry(0.075);
  const primaryMaterial = new MeshBasicMaterial({
    color: primary,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const secondaryMaterial = new MeshBasicMaterial({
    color: secondary,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });

  const linkPositions = [];
  const linkT = [];
  const linkOffset = [];

  const link = (from, to, offset) => {
    linkPositions.push(from.x, from.y, from.z, to.x, to.y, to.z);
    linkT.push(0, 1);
    linkOffset.push(offset, offset);
  };

  nodes.forEach((node, index) => {
    link(node, nodes[(index + 1) % nodes.length], index * 0.17);
    if (nodes[index + 2]) link(node, nodes[index + 2], 0.5 + index * 0.11);

    const mesh = new Mesh(
      nodeGeometry,
      index % 2 === 0 ? primaryMaterial : secondaryMaterial
    );
    mesh.position.copy(node).multiplyScalar(scale);
    mesh.rotation.set(index * 0.7, index * 1.1, 0);
    group.add(mesh);
  });

  const linkGeometry = new BufferGeometry();
  linkGeometry.setAttribute(
    "position",
    new Float32BufferAttribute(linkPositions.map((value) => value * scale), 3)
  );
  linkGeometry.setAttribute("aT", new Float32BufferAttribute(linkT, 1));
  linkGeometry.setAttribute("aOffset", new Float32BufferAttribute(linkOffset, 1));

  const linkMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uLinearOutput: shared.uLinearOutput,
      uIntensity: shared.uIntensity,
      uAppear: shared.uAppear,
      uPrimary: { value: primary },
      uPaper: { value: PAPER },
    },
    vertexShader: `
      ${PRELUDE}
      attribute float aT;
      attribute float aOffset;
      varying float vT;
      varying float vOffset;

      void main() {
        vT = aT;
        vOffset = aOffset;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${PRELUDE}
      ${EMIT}
      uniform float uTime;
      uniform float uIntensity;
      uniform float uAppear;
      uniform vec3 uPrimary;
      uniform vec3 uPaper;
      varying float vT;
      varying float vOffset;

      void main() {
        // One packet running the length of every link.
        float head = fract(uTime * 0.38 + vOffset);
        float packet = exp(-pow((vT - head) / 0.13, 2.0));
        vec3 color = mix(uPrimary, uPaper, packet * 0.85);
        float alpha = (0.34 + 0.66 * packet) * (0.6 + 0.4 * uIntensity) * uAppear;
        gl_FragColor = emit(shoulder(color * (0.8 + packet)), alpha);
      }
    `,
  });

  group.add(new LineSegments(linkGeometry, linkMaterial));

  const cageGeometry = (shellGeometries[model.shell] ?? shellGeometries.icosa)(1.02);
  const cage = new LineSegments(
    new EdgesGeometry(cageGeometry),
    new LineBasicMaterial({
      color: secondary,
      transparent: true,
      opacity: 0.45,
      blending: AdditiveBlending,
      depthWrite: false,
    })
  );
  cageGeometry.dispose();
  group.add(cage);

  group.traverse((child) => {
    child.renderOrder = 5;
  });

  return group;
};

// The write channel: a dashed beam from the caged index down into the horizon.
const createTether = (shared, length) => {
  const segments = 48;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const along = new Float32Array((segments + 1) * 2);

  // Object3D.lookAt aims +Z at its target, so the beam runs down +Z from the
  // caged index toward the horizon.
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    positions[index * 6 + 2] = t * length;
    positions[index * 6 + 5] = Math.min((index + 0.98) / segments, 1) * length;
    along[index * 2] = t;
    along[index * 2 + 1] = t;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aAlong", new Float32BufferAttribute(along, 1));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uLinearOutput: shared.uLinearOutput,
      uIngest: shared.uIngest,
      uAppear: shared.uAppear,
      uMint: { value: MINT },
      uPaper: { value: PAPER },
    },
    vertexShader: `
      ${PRELUDE}
      attribute float aAlong;
      varying float vAlong;

      void main() {
        vAlong = aAlong;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${PRELUDE}
      ${EMIT}
      uniform float uTime;
      uniform float uIngest;
      uniform float uAppear;
      uniform vec3 uMint;
      uniform vec3 uPaper;
      varying float vAlong;

      void main() {
        float packet = pow(fract(vAlong * 6.0 - uTime * 0.9), 6.0);
        // Stops at the horizon rather than running through it.
        float taper = smoothstep(0.0, 0.12, vAlong) * smoothstep(0.88, 0.7, vAlong);
        vec3 color = mix(uMint, uPaper, packet);
        gl_FragColor = emit(
          shoulder(color * (0.5 + packet * 2.0 + uIngest)),
          taper * (0.1 + 0.7 * packet) * uAppear
        );
      }
    `,
  });

  const tether = new LineSegments(geometry, material);
  tether.renderOrder = 5;
  return tether;
};

/* -------------------------------------------------------------------- scene */

// `embedded` builds the archive as an object in someone else's room rather than
// as its own stage: the studio places `root` in its scene and passes its own
// camera to `update`, so the light bends towards the visitor walking round it.
// The stars are left out, because indoors there is a wall where they would be.
// `tilt` tips the disk and all that goes round it, and leaves the well level.
export const createEventHorizonArchive = ({ detail, model, embedded = false, tilt = [0, 0, 0] }) => {
  const shared = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uIngest: { value: 0 },
    uRipple: { value: 0 },
    uAppear: { value: 1 },
    uPixelRatio: { value: 1 },
    uLinearOutput: { value: 0 },
  };

  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 200);
  const root = new Group();
  scene.add(root);
  const plane = new Group();
  plane.rotation.fromArray(tilt);
  root.add(plane);

  const hole = createHole({
    shared,
    tracks: detail.platterTracks,
    sky: !embedded,
    step: (Math.PI * 2) / detail.lightSteps,
    // In a room by day it has the sun to compete with.
    brightness: embedded ? 2.6 : 1,
  });
  hole.mesh.renderOrder = 3;
  plane.add(hole.mesh);
  root.add(createSpacetimeLattice(detail, shared));
  plane.add(createInfallStreams(detail, shared));

  // The shadow hides whatever stands behind it. A solid ball does that for the
  // lines and points, and for the room when there is one.
  const shadow = new Mesh(
    new SphereGeometry(1, 64, 48),
    new MeshBasicMaterial({ color: 0x000000, colorWrite: embedded })
  );
  shadow.renderOrder = 0;
  plane.add(shadow);

  const indexOrbit = new Group();
  const indexSpin = new Group();
  indexOrbit.add(indexSpin);
  indexOrbit.add(createTether(shared, Math.hypot(INDEX_ORBIT, INDEX_HEIGHT)));
  plane.add(indexOrbit);

  let constellation = null;
  const setIndexModel = (nextModel) => {
    if (constellation) {
      indexSpin.remove(constellation);
      disposeObject(constellation);
    }
    constellation = createIndexConstellation(nextModel, shared);
    indexSpin.add(constellation);
  };
  setIndexModel(model);

  let orbitRadius = 14;
  let elapsed = 0;
  let hover = 0;
  let hoverTarget = 0;
  let ingest = 0;
  let ripple = 0;
  let appear = 1;
  const pointer = { x: 0, y: 0 };
  const pointerTarget = { x: 0, y: 0 };
  const eye = new Vector3();
  let indexAngle = 0;

  // Only the hole mesh samples the gas. Use the same world-space bounding
  // sphere and projection as the renderer, including the studio mount's scale
  // and off-axis camera. Leave the clock running while it is out of view.
  const frustum = new Frustum();
  const clip = new Matrix4();
  const gasVisible = (viewer) => {
    viewer.updateWorldMatrix(true, false);
    hole.mesh.updateWorldMatrix(true, false);
    clip.multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip, viewer.coordinateSystem, viewer.reversedDepth);
    return frustum.intersectsObject(hole.mesh);
  };
  let deferred = false;
  let gas = null;
  let gasReady = 0;
  // Seconds since the gas was last drawn, and until the last flare is over.
  let gasAge = Infinity;
  let gasFrames = Infinity;
  let flaring = 0;
  let disposed = false;

  const resize = (width, height) => {
    camera.aspect = Math.max(width, 1) / Math.max(height, 1);
    camera.updateProjectionMatrix();

    const verticalFov = (camera.fov * Math.PI) / 180;
    const verticalDistance = FRAME_RADIUS / Math.tan(verticalFov / 2);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
    const horizontalDistance = FRAME_RADIUS / Math.tan(horizontalFov / 2);
    orbitRadius = Math.max(verticalDistance, horizontalDistance) * 0.92;

    // Re-place the camera without advancing the clock, so a still frame is
    // never left standing at the previous aspect's orbit.
    update(0);
  };

  // `viewer` is a camera in a host scene. Without one the archive flies its
  // own camera, exactly as it does on the home page.
  const update = (delta, viewer = null) => {
    elapsed += delta;

    hover += (hoverTarget - hover) * Math.min(1, delta * 5);
    ingest *= Math.exp(-delta * 2.6);
    ripple *= Math.exp(-delta * 1.5);
    appear += (1 - appear) * Math.min(1, delta * 2.6);
    pointer.x += (pointerTarget.x - pointer.x) * Math.min(1, delta * 3.2);
    pointer.y += (pointerTarget.y - pointer.y) * Math.min(1, delta * 3.2);

    shared.uTime.value = elapsed;
    shared.uIntensity.value = hover;
    shared.uIngest.value = ingest;
    shared.uRipple.value = ripple;
    shared.uAppear.value = appear;

    if (gas && (delta > 0 || gasReady < 1)) {
      gas.step(delta);
      gasAge += delta;
      // A jump in the clock is a new picture, not the last one a little later.
      if (delta > 1) gasFrames = Infinity;
      flaring -= delta;
      // In a still picture there is nothing to ease, so it is simply there.
      gasReady = delta > 0 ? Math.min(1, gasReady + delta / GAS_ARRIVAL_SECONDS) : 1;
    }

    if (viewer) {
      // The light is traced in the archive's own frame, wherever the host has
      // placed, turned and scaled it.
      plane.updateWorldMatrix(true, false);
      viewer.getWorldPosition(eye);
      plane.worldToLocal(eye);
    } else {
      // A slow drift with a low sightline, so the far side of the disk always
      // stands up over the shadow.
      const azimuth = elapsed * 0.07 + pointer.x * 0.42;
      const elevation = 0.155 + Math.sin(elapsed * 0.11) * 0.045 - pointer.y * 0.14;
      const distance = orbitRadius * (1 - hover * 0.08);
      camera.position.set(
        Math.sin(azimuth) * Math.cos(elevation) * distance,
        Math.sin(elevation) * distance,
        Math.cos(azimuth) * Math.cos(elevation) * distance
      );
      camera.lookAt(0, 0.06, 0);
      camera.rotateZ(-0.105);
      eye.copy(camera.position);
    }

    hole.setEye(eye);
    // Just inside the edge the shader draws, from however close.
    const distance = Math.max(eye.length(), 2);
    shadow.scale.setScalar(0.985 * distance * Math.sin(geodesic.shadowAngle(distance)));

    indexAngle = elapsed * 0.13 + 0.55;
    indexOrbit.position.set(
      Math.cos(indexAngle) * INDEX_ORBIT,
      INDEX_HEIGHT + Math.sin(elapsed * 0.5) * 0.1,
      Math.sin(indexAngle) * INDEX_ORBIT
    );
    indexOrbit.lookAt(0, 0, 0);
    indexSpin.rotation.y = elapsed * 0.42;
    indexSpin.rotation.x = Math.sin(elapsed * 0.31) * 0.28;
    // Tidal stretch: the cage is pulled long on the axis facing the hole.
    const stretch = 1 + (0.14 + ingest * 0.4) * Math.sin(elapsed * 0.9);
    const indexScale = appear * 0.68;
    indexSpin.scale.set(indexScale, indexScale * stretch, indexScale);
  };

  return {
    scene,
    camera,
    root,
    update,
    resize,
    setIndexModel: (nextModel) => {
      setIndexModel(nextModel);
      appear = 0.05;
    },
    setHover: (value) => {
      hoverTarget = value ? 1 : 0;
    },
    setPointer: (x, y) => {
      pointerTarget.x = Math.max(-1, Math.min(1, x));
      pointerTarget.y = Math.max(-1, Math.min(1, y));
    },
    setPixelRatio: (value) => {
      shared.uPixelRatio.value = value;
    },
    // Whether the host wants linear light or finished screen colour.
    setLinearOutput: (value) => {
      shared.uLinearOutput.value = value ? 1 : 0;
    },
    // Hand the disk over to Effekseer. Until that has loaded, and wherever it
    // cannot, the disk is drawn from noise and nothing else changes.
    ignite: async (renderer) => {
      try {
        const loaded = await createGas({ renderer, size: detail.gasTexels });
        if (disposed) {
          loaded.dispose();
          return false;
        }
        gas = loaded;
        return true;
      } catch (error) {
        console.warn("The archive's gas could not start.", error);
        return false;
      }
    },
    // Draw the gas as it now stands. Call before rendering the scene.
    develop: (viewer = null) => {
      if (!gas) return;
      gasFrames += 1;
      const due = gasAge > GAS_REDRAW_SECONDS && gasFrames >= GAS_REDRAW_FRAMES;
      if (deferred || due || (flaring > 0 && gasFrames >= 2)) {
        // Keep a missed redraw pending even if a flare ends off camera.
        deferred = embedded && viewer !== null && !gasVisible(viewer);
        if (deferred) return;
        // The first texture draw is deferred until here. A failed draw
        // should leave the same procedural disk as a failed load.
        try {
          gas.draw();
        } catch (error) {
          hole.setGas(null, 0);
          gas.dispose();
          gas = null;
          console.warn("The archive's gas could not render.", error);
          return;
        }
        gasAge = 0;
        gasFrames = 0;
      }
      hole.setGas(gas.texture, gasReady * gasReady * (3 - 2 * gasReady), gasAge);
    },
    // A write event: a clump falls in under the index and lights the disk, the
    // horizon shows its cells, and a gravitational wave leaves the throat.
    ingestPulse: () => {
      ingest = 1;
      ripple = 1;
      gas?.flare(indexAngle);
      flaring = FLARE_SECONDS;
    },
    settle: (seconds) => {
      update(seconds);
    },
    dispose: () => {
      disposed = true;
      gas?.dispose();
      gas = null;
      hole.dispose();
      disposeObject(root);
    },
  };
};

export default createEventHorizonArchive;
