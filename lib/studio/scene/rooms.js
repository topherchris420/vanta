import { buildSculptures } from "./sculptures";
import collectorCabinet from "../collectorCabinet";
import { bindingCount, boundBook, createBindings } from "./bindings";
// What is in each room. Positions come from the floor plan in
// lib/studio/layout.js; what is written on things comes from the practice
// model. Static geometry goes into the shared kit and is merged; anything the
// visitor can move, play, or switch is returned as a handle for the scene to
// animate.
import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  SpotLight,
  BoxGeometry,
  CatmullRomCurve3,
  Line,
  ShaderMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import instruments from "../instruments";
import compassModel from "../compassStudy";
import italianFigure from "../italianFigure";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  addChair,
  addFramedImage,
  addAtelierLamp,
  addSprigs,
  addGlow,
  addLabel,
  addLedStrip,
  addPlacard,
  addPlant,
  addShelf,
  addSlatWall,
  addSoftbox,
  addStool,
  addTable,
  addTrailingPlant,
  addWash,
} from "./props";
import {
  addAcousticPanel,
  addBankerLamp,
  addBentChair,
  addDiffuser,
  addGalleryBench,
  addJuteRug,
  lathe,
  addOttoman,
  addPot,
  addSideTable,
  addSnakePlant,
  addSofa,
  addTubChair,
  addVitrine,
} from "./furniture";
import { buildChordPress } from "./chordPress";
import { addRecordPlayer } from "./recordPlayer";
import { addOfficeChair } from "./taskChair";
import { createScreen } from "./screens";
import { createRandom, drawPlacard } from "./textures";
import { coverGlass, part } from "./kit";

const { createKeyboard, scatterGrains } = instruments;
const { compassStudy } = compassModel;

const FACE = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 };

const workById = (ctx, id) => ctx.practice.works.find((work) => work.id === id);
const channelById = (ctx, id) => ctx.practice.channels.find((channel) => channel.id === id);

// The full carpet has one set of UVs. Its weave repeats at a physical scale
// on a second set, leaving uv1 free for the shared floor-contact field.
const addRug = (ctx, [x, z], [width, depth], name, layered = false) => {
  const geometry = new PlaneGeometry(width, depth);
  const weaveUv = geometry.attributes.uv.clone();
  for (let i = 0; i < weaveUv.count; i++) {
    weaveUv.setXY(i, weaveUv.getX(i) * width / 0.32, weaveUv.getY(i) * depth / 0.32);
  }
  geometry.setAttribute("uv2", weaveUv);
  const material = new MeshPhysicalMaterial({
    map: ctx.surfaces.color(name, "#7a4538", false),
    normalMap: ctx.surfaces.normal("linen-normal", 2), roughness: 0.97,
    // Wool pile: a warm, broad sheen that lifts the pattern at grazing angles.
    sheen: 0.45, sheenRoughness: 0.72, sheenColor: 0xb09a80,
    alphaTest: 0.44,
  });
  material.normalScale.setScalar(0.28);
  material.userData.floorContact = true;
  const rug = new Mesh(geometry, material);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(x, layered ? 0.014 : 0.007, z);
  rug.receiveShadow = true;
  ctx.scene.add(rug);
};

const accentLight = (ctx, light) => {
  ctx.accents.push(light);
  ctx.scene.add(light);
  if (light.target) ctx.scene.add(light.target);
  return light;
};

const statusLine = (work) => [work.year, ...work.status].filter(Boolean).join(" · ");

// A lit screen is a light source: it is drawn a little past paper white when
// the picture is rendered in high dynamic range.
const asSource = (ctx, material, gain = 0.22) => {
  material.userData = { ...material.userData, source: material.color.clone(), gain };
  ctx.sources.push(material);
  return material;
};

/* -------------------------------------------------------------------- hall */

function buildHall(ctx, dyn) {
  const { kit, m } = ctx;
  addJuteRug(ctx, [0, -0.25], [4.0, 2.9]);
  addRug(ctx, [0, -0.25], [3.4, 2.12], "ushak-hall", true);

  // The desk: a walnut slab on two blackened steel columns.
  kit.box(m.tableWalnut, [2.3, 0.045, 0.9], [0, 0.728, -0.33], null, { bevel: 0.012 });
  [-0.86, 0.86].forEach((x) => {
    kit.box(m.steel, [0.075, 0.67, 0.1], [x, 0.37, -0.33]);
    kit.box(m.steel, [0.085, 0.035, 0.72], [x, 0.018, -0.33], null, { bevel: 0.01 });
    kit.box(m.steel, [0.06, 0.03, 0.6], [x, 0.69, -0.33]);
  });
  kit.box(m.steel, [1.66, 0.05, 0.03], [0, 0.66, -0.6]);

  // Inlaid brass and two shallow stationery drawers flanking the chair.
  kit.box(m.brass, [2.277, .004, .003], [0, .732, .12], null, { bevel: 0 });
  for (const side of [-1, 1]) {
    const x = .806 * side;
    kit.box(m.brass, [.003, .004, .875], [1.15 * side, .732, -.33], null, { bevel: 0 });
    kit.box(m.darkWood, [.566, .116, .32], [x, .647, -.076]);
    kit.box(m.walnut, [.55, .1, .018], [x, .647, .09]);
    for (const offset of [-.067, .067]) {
      kit.cylinder(m.brassDull, { radius: .012, height: .024 }, [x + offset, .647, .11], [Math.PI/2, 0, 0]);
    }
    kit.cylinder(m.brass, { radius: .006, height: .164 }, [x,.647,.124], [0,0,Math.PI/2]);
    for (const y of [.052,.084,.548]) {
      kit.box(m.brassDull, [.078,.011,.103], [.86*side,y,-.33]);
    }
  }

  // The monitor. Its screen is live (see screens.js).
  kit.box(m.plastic, [1.03, 0.63, 0.03], [0, 1.27, -0.505], null, { bevel: 0.01 });
  kit.box(m.aluminium, [0.07, 0.36, 0.035], [0, 0.95, -0.545]);
  kit.box(m.aluminium, [0.3, 0.012, 0.2], [0, 0.757, -0.52], null, { bevel: 0.005 });
  const monitor = createScreen(768, 448);
  const screenMesh = new Mesh(
    new PlaneGeometry(0.97, 0.566),
    asSource(ctx, new MeshBasicMaterial({ map: monitor.texture, toneMapped: false }))
  );
  screenMesh.position.set(0, 1.27, -0.489);
  coverGlass(screenMesh, m.screenGlass);
  ctx.scene.add(screenMesh);
  dyn.monitor = { screen: monitor, mesh: screenMesh };
  // The monitor washes the desk in its own light.
  dyn.monitorLight = accentLight(ctx, new PointLight(0x89f2c2, 0.5, 2.4, 2));
  dyn.monitorLight.position.set(0, 1.25, -0.25);

  // Keyboard, mouse, a notebook, a mug.
  kit.box(m.aluminium, [0.44, 0.014, 0.14], [0, 0.758, -0.12], null, { bevel: 0.005 });
  const keyRows = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1.6], [1.4,1,1,1,1,1,1,1,1,1,1,1,1.2],
    [1.6,1,1,1,1,1,1,1,1,1,1,2], [2,1,1,1,1,1,1,1,1,1,2.6], [1.2,1.2,1.2,6.2,1.2,1.2,1.4],
  ];
  keyRows.forEach((row, r) => {
    const unit = 0.412 / row.reduce((sum, key) => sum + key, 0);
    let left = -0.206;
    row.forEach((key) => {
      const pitch = unit * key;
      kit.box(m.ebony, [pitch - 0.002, 0.006, 0.021], [left + pitch / 2, 0.768, -0.17 + r * 0.025], null, { bevel: 0 });
      left += pitch;
    });
  });
  kit.sphere(m.ivory, { radius: 1, scale: [0.032, 0.018, 0.052], segments: 24 }, [0.36, 0.761, -0.1]);
  kit.sphere(m.rubber, { radius: 1, scale: [0.003, 0.005, 0.009], segments: 12 }, [0.36, 0.777, -0.115]);
  kit.box(m.paper, [0.2, 0.008, 0.27], [-0.66, 0.755, -0.16], [0, 0.12, 0]);
  kit.cylinder(m.brassDull, { radius: 0.004, height: 0.16, segments: 6 }, [-0.52, 0.756, -0.08], [0, 0.4, Math.PI / 2]);
  kit.add(m.ceramic, lathe([[0,0], [0.033,0], [0.039,0.005], [0.043,0.091],
    [0.042,0.095], [0.039,0.095], [0.038,0.091], [0.034,0.012], [0,0.012]]), [-0.4, 0.751, -0.42]);
  kit.cylinder(m.coffee, { radius: 0.0376, height: 0.001, segments: 32 }, [-0.4, 0.826, -0.42]);
  kit.torus(m.ceramic, { radius: 0.027, tube: 0.006, segments: 24, tubeSegments: 8 }, [-0.36, 0.802, -0.42]);

  // The full desk keeps the work the print leaves out.
  addLabel(ctx, {
    size: [0.185, 0.244],
    position: [-0.66, 0.76, -0.16],
    rotation: [-Math.PI / 2, 0.12, 0],
    width: 128,
    draw(context, { width, height }) {
      context.fillStyle = "#d8cbab";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#a68e68";
      context.lineWidth = 1;
      for (let y = 35; y < height - 12; y += 16) {
        context.beginPath();
        context.moveTo(11, y);
        context.lineTo(width - 10, y);
        context.stroke();
      }
      context.strokeStyle = "#453831";
      context.lineWidth = 2;
      for (const [y, end] of [[44, 102], [60, 109], [76, 65]]) {
        context.beginPath();
        context.moveTo(18, y);
        context.bezierCurveTo(28, y - 5, 31, y + 4, 39, y - 1);
        context.bezierCurveTo(48, y - 5, end - 9, y + 4, end, y - 3);
        context.stroke();
      }
      context.strokeStyle = "#795845";
      context.beginPath();
      context.moveTo(14, 62);
      context.lineTo(112, 55);
      context.stroke();
    },
  });
  kit.torus(m.coffee, { radius: 0.032, tube: 0.001, segments: 24, tubeSegments: 5, arc: 5.6 },
    [-0.295, 0.751, -0.42], [-Math.PI / 2, 0, 0]);

  // The visitor's letter is a separate paper prop, not a replacement for
  // Out of Frame or Second Draft. Its dated heading is the terminal clue.
  const letter = ctx.layout.objects.find((object) => object.id === "titanic-letter");
  if (letter) {
    const page = new Mesh(
      new PlaneGeometry(...letter.letter.size),
      new MeshStandardMaterial({ map: ctx.loadImage(letter.letter.src), roughness: 0.92 })
    );
    page.position.set(...letter.anchor);
    page.rotation.set(-Math.PI / 2, 0, 0.04, "YXZ");
    page.receiveShadow = true;
    ctx.scene.add(page);
  }

  // A small paper print next to the notebook, placed by its interaction anchor.
  const deskPrint = ctx.layout.objects.find((object) => object.id === "desk-photograph");
  if (deskPrint) addLabel(ctx, {
    size: [0.22, 0.15],
    position: deskPrint.anchor,
    rotation: [-Math.PI / 2, 0, -0.13],
    width: 176,
    draw(context, { width, height }) {
      context.fillStyle = "#d8cbb0";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#51463c";
      context.fillRect(8, 8, width - 16, height - 22);
      context.fillStyle = "#30322b";
      context.fillRect(39, 31, 91, 57);
      context.strokeStyle = "#8c8573";
      context.strokeRect(44, 35, 79, 46);
      context.fillStyle = "#c9b99b";
      context.fillRect(73, 51, 23, 9);
      context.fillStyle = "#24241e";
      context.fillRect(143, 37, 3, 45);
    },
  });

  // The second draft sits under the desk lamp, across from the photograph.
  const tracing = ctx.layout.objects.find((object) => object.id === "second-draft");
  if (tracing) addLabel(ctx, {
    size: [0.195, 0.135],
    position: tracing.anchor,
    rotation: [-Math.PI / 2, 0, 0.08],
    width: 144,
    draw(context, { width, height }) {
      // Muted ink and paper pigments retain detail under the close desk lamp.
      context.fillStyle = "#826b4c";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#a08b69";
      context.fillRect(7, 3, width - 13, height - 11);
      context.strokeStyle = "#3e2a22";
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(40, 76);
      context.bezierCurveTo(61, 70, 78, 26, 111, 19);
      context.moveTo(60, 56);
      context.quadraticCurveTo(52, 44, 72, 33);
      context.quadraticCurveTo(74, 45, 60, 56);
      context.moveTo(79, 37);
      context.quadraticCurveTo(96, 32, 110, 42);
      context.quadraticCurveTo(94, 47, 79, 37);
      context.stroke();
      context.fillStyle = "#af9876";
      context.beginPath();
      context.moveTo(width - 31, height - 8);
      context.lineTo(width - 25, height - 23);
      context.lineTo(width - 6, height - 23);
      context.closePath();
      context.fill();
    },
  });

  // A studio-made slate, separate from the tracing paper and the laptop.
  const slate = ctx.layout.objects.find((object) => object.id === "italian-figure");
  if (slate) {
    const [x, y, z] = slate.anchor;
    kit.box(m.steel, [0.18, 0.018, 0.175], [x, y - 0.011, z], [0, -0.09, 0], { bevel: 0.009 });
    addLabel(ctx, {
      size: [0.176, 0.17],
      position: slate.anchor,
      rotation: [-Math.PI / 2, 0, -0.09],
      width: 128,
      draw(context, { width, height }) {
        context.fillStyle = "#4d514d";
        context.fillRect(0, 0, width, height);
        const random = createRandom(409);
        for (let i = 0; i < 550; i += 1) {
          const px = random() * width;
          const py = random() * height;
          context.fillStyle = i % 2 ? "#bac0a536" : "#161a1760";
          context.fillRect(px, py, 1.4 + random() * 2, 0.7);
        }
        context.save();
        context.translate(width * 0.09, height * 0.072);
        context.scale(width * 0.82 / 180, height * 0.86 / 176);
        context.fillStyle = "#d7c4a4";
        for (const mark of italianFigure.MARKS) context.fill(new Path2D(mark));
        context.restore();
      },
    });
  }

  // A laptop beside the monitor, lid open on an editor.
  const laptop = kit.at([0.78, 0.751, -0.26], -0.38);
  laptop.box(m.aluminium, [0.33, 0.014, 0.23], [0, 0.007, 0], null, { bevel: 0.005 });
  laptop.box(m.ebony, [0.29, 0.002, 0.12], [0, 0.015, -0.03]);
  laptop.box(m.aluminium, [0.33, 0.215, 0.008], [0, 0.118, -0.14], [-0.28, 0, 0], { bevel: 0.003 });
  const lid = addLabel(ctx, {
    size: [0.305, 0.19],
    position: laptop.place([0, 0.119, -0.134]),
    rotation: [-0.28, -0.38, 0],
    width: 480,
    glow: true,
    draw: (context, { width, height }) => {
      context.fillStyle = "#07100d";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "rgba(242,251,247,0.08)";
      context.fillRect(0, 0, width * 0.2, height);
      const random = createRandom(12);
      const colors = ["#89f2c2", "#e7b85e", "#f2fbf7", "#9dafaa"];
      for (let row = 0; row < 15; row += 1) {
        let x = width * 0.24 + Math.floor(random() * 3) * 16;
        const y = 16 + row * 18;
        const words = 1 + Math.floor(random() * 5);
        for (let word = 0; word < words; word += 1) {
          const length = 14 + random() * 60;
          context.fillStyle = colors[Math.floor(random() * colors.length)];
          context.globalAlpha = 0.75;
          context.fillRect(x, y, length, 5);
          x += length + 8;
        }
      }
      context.globalAlpha = 1;
    },
  });
  asSource(ctx, lid.material, 0.15);

  // A microphone on a boom arm, clamped to the desk.
  kit.box(m.steel, [0.05, 0.06, 0.06], [-1.06, 0.74, -0.62]);
  kit.tube(m.steel, [[-1.06, 0.77, -0.62], [-1.0, 1.22, -0.56], [-0.72, 1.36, -0.2]], { radius: 0.009, segments: 14, radial: 8 });
  kit.cylinder(m.ebony, { radius: 0.03, height: 0.16, segments: 20 }, [-0.66, 1.3, -0.1], [1.1, -0.55, 0]);
  kit.cylinder(m.aluminium, { radius: 0.031, height: 0.012, segments: 20 }, [-0.627, 1.262, -0.045], [1.1, -0.55, 0]);

  // A brass desk lamp, angled over the notebook.
  kit.cylinder(m.brass, { radius: 0.08, height: 0.018, segments: 28 }, [0.98, 0.759, -0.62]);
  kit.cylinder(m.brass, { radius: 0.009, height: 0.42, segments: 8 }, [0.98, 0.97, -0.6], [0.25, 0, 0]);
  kit.cylinder(m.brass, { radius: 0.009, height: 0.36, segments: 8 }, [0.92, 1.25, -0.45], [-0.9, 0.4, 0.4]);
  kit.cylinder(m.brass, { radius: 0.03, radiusTop: 0.075, height: 0.12, segments: 24, open: true }, [0.82, 1.31, -0.33], [Math.PI - 0.5, 0, 0.3]);
  kit.sphere(m.bulb, { radius: 0.022, segments: 12 }, [0.815, 1.29, -0.32]);
  dyn.deskLight = accentLight(ctx, new PointLight(0xffc98a, 1.2, 3, 2));
  dyn.deskLight.position.set(0.8, 1.24, -0.3);

  addOfficeChair(ctx, [1.15, 0.9], -0.75);

  // What else lives on the desk: a felt mat under the keyboard, cuttings
  // in a stoneware bottle, a stack of notebooks, a pen pot.
  kit.box(m.feltDark, [0.78, 0.004, 0.32], [0.05, 0.752, -0.14], null, { bevel: 0 });
  addSprigs(ctx, [-0.86, 0.751, -0.56], 88, .78);
  [[0.024, 0.04], [0.02, 0.0], [0.028, -0.03]].forEach(([thick, turn], index) => {
    kit.box(ctx.books[(index * 2 + 3) % ctx.books.length], [0.17, thick, 0.23], [0.42, 0.751 + 0.012 + index * 0.026, -0.58], [0, turn, 0]);
  });
  addPot(ctx, [0.6, -0.66], { radius: 0.03, height: 0.1, shape: "taper", material: m.ceramic, y: 0.751 });
  [[0.005, 0.004], [-0.006, 0.002]].forEach(([dx, dz], index) =>
    kit.cylinder(index ? m.brassDull : m.ebony, { radius: 0.004, height: 0.14, segments: 6 }, [0.6 + dx, 0.84, -0.66 + dz], [0.12 * (index ? 1 : -1), 0, 0.1])
  );

  // The key light: a softbox on a stand, the way a room is lit for filming.
  const softbox = addSoftbox(ctx, [2.67, 0.75], { aim: [0.35, 1.1, -0.12], height: 2.28, size: 0.54 });
  const key = new SpotLight(0xfff0dc, 34, 9, 0.78, 0.95, 1.6);
  key.position.set(softbox.face[0], softbox.face[1], softbox.face[2]);
  key.target.position.set(0.35, 1.1, -0.12);
  ctx.scene.add(key, key.target);
  dyn.keyLight = key;

  // A fluted opal lamp by the Library door.
  const globe = addAtelierLamp(ctx, [-2.89, -1.0]);
  dyn.atelierLight = accentLight(ctx, new PointLight(0xffd6a6, 1.3, 5, 2));
  dyn.atelierLight.position.set(globe[0], globe[1], globe[2]);

  // Walnut slats on the two short walls of the Hall, lit from a cove above
  // and from the floor.
  addSlatWall(ctx, {
    center: [-3.379, 1.85, 0],
    facing: FACE.west,
    width: 1.98,
    height: 3.5,
    washes: [
      { at: 1, direction: -1, reach: 0.4 },
      { at: 0, direction: 1, reach: 0.2, strength: 0.7 },
    ],
  });
  addSlatWall(ctx, {
    center: [3.379, 1.85, 0],
    facing: FACE.east,
    width: 1.98,
    height: 3.5,
    washes: [
      { at: 1, direction: -1, reach: 0.42, strength: 0.9 },
      { at: (2.1 - 0.1) / 3.5, direction: -1, reach: 0.32 },
      { at: 0, direction: 1, reach: 0.2, strength: 0.7 },
    ],
  });
  // A shelf over the Now board: a plant, a few books, a metronome.
  const shelf = addShelf(ctx, { center: [3.352, 2.12, 0], facing: FACE.east, width: 1.72, depth: 0.22, strip: false });
  addTrailingPlant(ctx, shelf(-0.62), { seed: 21 });
  [[0.5, 0.2, 0.034, 0], [0.5, 0.19, 0.028, 0.034], [0.49, 0.2, 0.03, 0.062]].forEach(([along, length, thick, lift], index) => {
    const at = shelf(along, 0.017 + lift + thick / 2);
    kit.box(ctx.books[(index * 3 + 1) % ctx.books.length], [0.15, thick, length], at, [0, 0.1 * index, 0]);
  });
  const tick = shelf(0, 0.017 + 0.085);
  kit.cylinder(m.walnut, { radius: 0.062, radiusTop: 0.02, height: 0.17, segments: 4 }, tick, [0, Math.PI / 4, 0]);
  kit.box(m.brass, [0.004, 0.13, 0.004], [tick[0] - 0.046, tick[1] + 0.005, tick[2] + 0.02], [0.3, 0, 0]);

  // The chimes: five tubes, one per room, cut to the lengths their notes ask
  // for. A tube's pitch goes as one over its length squared, so length goes as
  // one over the square root of frequency.
  const bar = { x: -3.12, y: 2.62 };
  kit.cylinder(m.brass, { radius: 0.016, height: 0.79, segments: 12 }, [bar.x, bar.y, 0.54], [Math.PI / 2, 0, 0]);
  [0.155, 0.925].forEach((z) => {
    kit.box(m.steel, [0.28, 0.03, 0.03], [-3.25, bar.y, z]);
    kit.box(m.steel, [0.02, 0.18, 0.08], [-3.37, bar.y, z]);
  });
  const voiced = [...ctx.practice.channels].sort((a, b) => a.frequency - b.frequency);
  dyn.chimes = voiced.map((channel, index) => {
    const length = 18.2 / Math.sqrt(channel.frequency);
    const group = new Group();
    group.position.set(bar.x, bar.y, 0.84 - index * 0.15);
    const string = part(new CylinderGeometry(0.002, 0.002, 0.07, 4), ctx.m.rubber, [0, -0.035, 0], { shadow: false });
    const tube = part(new CylinderGeometry(0.021, 0.021, length, 18, 1, true), ctx.m.aluminium, [0, -0.07 - length / 2, 0]);
    const cap = part(new CylinderGeometry(0.022, 0.022, 0.012, 18), ctx.m.brass, [0, -0.07, 0]);
    group.add(string, tube, cap);
    addLabel(ctx, {
      parent: group,
      size: [0.07, 0.04],
      position: [0.024, -0.07 - length + 0.06, 0],
      rotation: [0, Math.PI / 2, 0],
      width: 128,
      draw: (context, { width, height, fonts }) => {
        context.fillStyle = "#b89250";
        context.fillRect(0, 0, width, height);
        context.fillStyle = "#050806";
        context.font = `700 ${Math.round(height * 0.6)}px ${fonts.mono}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(channel.note, width / 2, height / 2);
      },
    });
    ctx.scene.add(group);
    return { group, channel: channel.id, note: channel.note, frequency: channel.frequency, swing: 0, velocity: 0 };
  });
  addPlacard(ctx, {
    size: [0.46, 0.24],
    position: [-3.347, 1.06, 0.54],
    rotation: [0, FACE.west, 0],
    width: 460,
    content: {
      eyebrow: "The chord",
      title: voiced.map((channel) => channel.note).join(" · "),
      lines: ["One chime for each room. Pull a print."],
      ground: "#151d1a",
      ink: "#f2fbf7",
      accent: "#e7b85e",
    },
  });

  dyn.chordPress = buildChordPress(ctx);

  // The Now board: one card, chosen by hand.
  const { now } = ctx.practice;
  const nowWork = workById(ctx, now.work);
  kit.box(m.card, [0.022, 0.8, 1.1], [3.342, 1.52, 0]);
  kit.box(m.darkWood, [0.034, 0.84, 0.03], [3.338, 1.52, -0.565]);
  kit.box(m.darkWood, [0.034, 0.84, 0.03], [3.338, 1.52, 0.565]);
  addPlacard(ctx, {
    size: [0.5, 0.36],
    position: [3.328, 1.6, 0.18],
    rotation: [0, FACE.east, 0.02],
    width: 500,
    content: { eyebrow: `Now · as of ${now.asOf}`, title: nowWork.title, lines: [now.text] },
  });
  const circle = channelById(ctx, "instruments").artifact;
  const photo = new Mesh(
    new PlaneGeometry(0.3, 0.3 * (circle.height / circle.width)),
    new MeshStandardMaterial({ map: ctx.loadImage(circle.src), roughness: 0.7 })
  );
  photo.position.set(3.328, 1.38, -0.3);
  photo.rotation.set(0, FACE.east, -0.04, "YXZ");
  ctx.scene.add(photo);
  [[3.323, 1.76, 0.18], [3.323, 1.47, -0.3]].forEach((position) =>
    kit.sphere(m.amber, { radius: 0.009, segments: 8 }, position)
  );

  // Plants, because someone lives here.
  addPlant(ctx, [2.9, 3.7], { height: 1.95, leaves: 18, leaf: 0.5, seed: 77 });
  addSnakePlant(ctx, [-2.95, 3.75], { seed: 14, blades: 13, height: 1.0, pot: 0.16, material: m.terracotta });
  addPlant(ctx, [-2.9, -4.1], { height: 1.87, leaves: 21, leaf: 0.43, pot: 0.208, seed: 31 });
}

/* ------------------------------------------------------------------ archive */

function buildArchiveInstallation(ctx, dyn) {
  const { kit, m } = ctx;
  const cx = 0;
  const cz = -6.4;
  kit.cylinder(m.stone, { radius: 1.45, height: 0.32, segments: 72 }, [cx, 0.16, cz]);
  kit.cylinder(m.steel, { radius: 1.2, height: 0.04, segments: 72 }, [cx, 0.34, cz]);
  kit.torus(m.brass, { radius: 1.45, tube: 0.014, segments: 96 }, [cx, 0.322, cz], [Math.PI / 2, 0, 0]);
  kit.torus(m.brass, { radius: 1.32, tube: 0.02, segments: 96 }, [cx, 2.9, cz], [Math.PI / 2, 0, 0]);
  kit.torus(m.steel, { radius: 1.32, tube: 0.03, segments: 96 }, [cx, 0.36, cz], [Math.PI / 2, 0, 0]);

  // Four posts carry the optics: a brass-ringed lens on each, aimed at the
  // throat, like the collimators round a sample.
  for (let index = 0; index < 4; index += 1) {
    const angle = Math.PI / 4 + (index * Math.PI) / 2;
    const px = cx + Math.cos(angle) * 1.32;
    const pz = cz + Math.sin(angle) * 1.32;
    kit.cylinder(m.steel, { radius: 0.024, height: 2.56, segments: 10 }, [px, 1.62, pz]);
    const lx = cx + Math.cos(angle) * 1.2;
    const lz = cz + Math.sin(angle) * 1.2;
    const facing = Math.atan2(cx - lx, cz - lz);
    kit.torus(m.brass, { radius: 0.085, tube: 0.014, segments: 32, tubeSegments: 8 }, [lx, 1.62, lz], [0, facing, 0]);
    kit.cylinder(m.glassClear, { radius: 0.08, height: 0.012, segments: 24 }, [lx, 1.62, lz], [Math.PI / 2, facing, 0]);
    kit.box(m.steel, [0.12, 0.03, 0.03], [(px + lx) / 2, 1.62, (pz + lz) / 2], [0, facing + Math.PI / 2, 0]);
  }

  // Two gimbal rings turn slowly round the archive.
  const rings = new Group();
  rings.position.set(cx, 1.62, cz);
  const ringA = new Mesh(new TorusGeometry(1.14, 0.011, 8, 120), m.brass);
  const ringB = new Mesh(new TorusGeometry(1.04, 0.008, 8, 120), m.brassDull);
  ringA.rotation.x = Math.PI / 2 + 0.32;
  ringB.rotation.y = Math.PI / 2;
  ringB.rotation.x = 0.4;
  [ringA, ringB].forEach((ring) => {
    ring.castShadow = true;
    rings.add(ring);
  });
  ctx.scene.add(rings);
  dyn.archiveRings = { group: rings, ringA, ringB };

  // A glass hood over the whole instrument.
  // Black, since glass scatters no light of its own: a white pane would lay a
  // veil over the one thing in the room that has to be dark.
  const hoodGlass = m.glassClear.clone();
  hoodGlass.color.set(0x000000);
  const hood = new Mesh(new CylinderGeometry(1.33, 1.33, 2.54, 72, 1, true), hoodGlass);
  hood.position.set(cx, 1.63, cz);
  hood.renderOrder = 10;
  ctx.scene.add(hood);

  // The read-out on its own small stand at the front.
  kit.box(m.steel, [0.05, 0.86, 0.05], [0.95, 0.43, -5.12]);
  kit.box(m.steel, [0.42, 0.03, 0.3], [0.95, 0.875, -5.12], [-0.5, 0, 0]);
  const works = ctx.practice.works.length;
  const records = ctx.documents.length;
  addLabel(ctx, {
    size: [0.38, 0.26],
    position: [0.95, 0.9, -5.105],
    rotation: [-0.5, 0, 0],
    width: 512,
    glow: true,
    source: 0.1,
    draw: (context, info) =>
      drawPlacard(context, info, {
        eyebrow: "Event Horizon Archive",
        title: `${works} works, ${records} sources`,
        lines: ["One surface. Cross it to reach the research atlas."],
        ground: "#050806",
        ink: "#f2fbf7",
        accent: "#89f2c2",
      }),
  });

  // The archive is wired to the workstation: one cable across the floor.
  kit.tube(m.rubber, [
    [0.75, 0.33, -5.2],
    [0.7, 0.02, -4.7],
    [0.45, 0.02, -3.2],
    [0.62, 0.02, -1.6],
    [0.55, 0.02, -0.82],
    [0.4, 0.4, -0.72],
  ], { radius: 0.013, segments: 40 });

  // Behind it, between the windows: walnut slats, lit from above and below
  // and left dark across the middle, where the archive hangs.
  addSlatWall(ctx, {
    center: [0, 1.95, -8.999],
    facing: FACE.north,
    width: 2.42,
    height: 3.7,
    washes: [
      { at: 1, direction: -1, reach: 0.3 },
      { at: 0, direction: 1, reach: 0.2, strength: 0.75 },
    ],
  });

  // By the glass, a pair of tub chairs and their side tables: somewhere to
  // sit with the archive and the view.
  addTubChair(ctx, [-2.55, -7.75], -2.39, { fabric: m.fabric });
  addTubChair(ctx, [2.55, -7.75], 0.43, { fabric: m.fabric });
  addSideTable(ctx, [-3.03, -8.61], { height: 0.5, radius: 0.2 });
  addSideTable(ctx, [3.03, -8.61], { height: 0.5, radius: 0.2 });
  addSprigs(ctx, [-3.03, .5, -8.53], 119);
  [[0.02, 0], [0.016, 0.3]].forEach(([thick, turn], index) =>
    kit.box(ctx.books[(index * 4 + 2) % ctx.books.length], [0.15, thick, 0.21], [3.03, 0.5 + 0.01 + index * 0.02, -8.61], [0, turn, 0])
  );
  kit.cylinder(m.ceramic, { radius: 0.038, radiusTop: 0.041, height: 0.085, segments: 24 }, [3.02, 0.5 + 0.0425 + 0.04, -8.6]);

  // The light of the disk itself, on whatever stands round it.
  dyn.archiveLight = accentLight(ctx, new PointLight(0xffc58c, 2.6, 6, 2));
  dyn.archiveLight.position.set(cx, 1.4, cz + 0.4);
  dyn.archiveMount = new Group();
  dyn.archiveMount.position.set(cx, 1.66, cz);
  dyn.archiveMount.scale.setScalar(0.3);
  ctx.scene.add(dyn.archiveMount);
}

/* ------------------------------------------------------------------ library */

const shelfRow = (ctx, random, { from, to, y, gap, along, front }) => {
  const north = along === "x";
  // The spine faces the room. The page block sits behind the shelf lip.
  const place = (cursor, height, inset) => north ? [cursor, height, front - inset] : [front + inset, height, cursor];
  const yaw = north ? 0 : -Math.PI / 2;
  const make = (w, h, d) => boundBook(w, h, d, Math.floor(random() * bindingCount));
  let cursor = from;
  while (to - cursor > 0.035) {
    if (random() < 0.065) {
      cursor += 0.035 + random() * 0.09;
      continue;
    }
    const depth = 0.15 + random() * 0.075;
    const inset = depth / 2 + 0.018 + random() * 0.032;
    if (to - cursor > 0.27 && random() < 0.085) {
      const length = 0.18 + random() * 0.08;
      const count = 2 + Math.floor(random() * 4);
      let bottom = y;
      for (let i = 0; i < count; i++) {
        const thickness = 0.023 + random() * 0.018;
        const angle = yaw + (i % 3 === 0 ? Math.PI : 0) + (random() - 0.5) * 0.07;
        ctx.kit.add(ctx.bindings, make(thickness, length, depth), place(cursor + length / 2, bottom + thickness / 2, inset), [0, angle, Math.PI / 2]);
        bottom += thickness;
      }
      cursor += length + 0.008;
    } else {
      const width = Math.min(to - cursor, 0.022 + random() * 0.037);
      const height = Math.min(gap - 0.04, 0.19 + random() * 0.15);
      ctx.kit.add(ctx.bindings, make(width, height, depth), place(cursor + width / 2, y + height / 2, inset), [0, yaw, 0]);
      cursor += width + 0.002;
    }
  }
};

function buildLibrary(ctx, dyn) {
  const { kit, m } = ctx;
  const random = createRandom(2021);

  // The north wall of books, floor to nearly the ceiling.
  const levels = [0.12, 0.56, 1.0, 1.44, 1.88, 2.32, 2.76, 3.2];
  const north = { x0: -8.2, x1: -3.7, back: -9, front: -8.52 };
  kit.slab(m.darkWood, [north.x0, north.x1], [0, 3.55], [north.back, north.back + 0.02]);
  levels.forEach((y) => kit.slab(m.darkWood, [north.x0, north.x1], [y - 0.025, y], [north.back, north.front]));
  kit.slab(m.darkWood, [north.x0, north.x1], [3.52, 3.56], [north.back, north.front]);
  // A cornice and a kick plinth, so the case reads as joinery, not shelving.
  kit.slab(m.walnut, [north.x0 - 0.03, north.x1 + 0.03], [3.56, 3.64], [north.back, north.front + 0.04]);
  kit.slab(m.walnut, [north.x0, north.x1], [0, 0.1], [north.front - 0.035, north.front - 0.015]);
  const bays = 4;
  for (let index = 0; index <= bays; index += 1) {
    const x = north.x0 + ((north.x1 - north.x0) * index) / bays;
    kit.slab(m.darkWood, [x - 0.02, x + 0.02], [0, 3.56], [north.back, north.front]);
  }
  for (let index = 0; index < bays; index += 1) {
    const x0 = north.x0 + ((north.x1 - north.x0) * index) / bays + 0.03;
    const x1 = north.x0 + ((north.x1 - north.x0) * (index + 1)) / bays - 0.03;
    levels.slice(0, -1).forEach((y, level) => {
      shelfRow(ctx, random, { from: x0, to: x1, y, gap: levels[level + 1] - y - 0.025, along: "x", front: north.front - 0.02 });
    });
  }
  // A strip under the cornice lights the spines.
  addLedStrip(ctx, { center: [-5.95, 3.49, -8.5], facing: FACE.north, length: 4.4 });
  [-7.2, -4.75].forEach((x) => {
    const light = accentLight(ctx, new PointLight(0xffc58c, 6, 5, 2));
    light.position.set(x, 3.1, -8.05);
  });
  addLedStrip(ctx, { center: [-3.94, 2.335, -6.15], facing: FACE.east, length: 4.4 });
  addWash(ctx, { center: [-3.62, 2.34 + 0.55, -6.15], facing: FACE.east, size: [4.7, 1.1], strength: 0.5, up: true });
  addPlant(ctx, [-9.35, -0.75], { height: 1.84, leaves: 19, leaf: 0.44, pot: 0.18, seed: 58 });

  // A library ladder on a brass rail.
  kit.cylinder(m.brass, { radius: 0.012, height: 4.5, segments: 8 }, [-5.95, 3.0, -8.46], [0, 0, Math.PI / 2]);
  [-0.22, 0.22].forEach((dx) => kit.box(m.oak, [0.04, 3.1, 0.05], [-5.2 + dx, 1.52, -8.15], [-0.2, 0, 0]));
  for (let rung = 0; rung < 9; rung += 1) {
    const y = 0.25 + rung * 0.33;
    kit.cylinder(m.oak, { radius: 0.014, height: 0.44, segments: 8 }, [-5.2, y, -8.15 + (y - 1.52) * -0.2], [0, 0, Math.PI / 2]);
  }

  // A lower case along the partition, spines facing west.
  const eastLevels = [0.12, 0.56, 1.0, 1.44, 1.88];
  kit.slab(m.darkWood, [-3.64, -3.62], [0, 2.3], [-8.4, -3.9]);
  eastLevels.forEach((y) => kit.slab(m.darkWood, [-3.98, -3.62], [y - 0.025, y], [-8.4, -3.9]));
  kit.slab(m.darkWood, [-3.98, -3.62], [2.28, 2.32], [-8.4, -3.9]);
  [-8.4, -6.15, -3.9].forEach((z) => kit.slab(m.darkWood, [-3.98, -3.62], [0, 2.32], [z - 0.02, z + 0.02]));
  [[-8.37, -6.18], [-6.12, -3.93]].forEach(([z0, z1]) =>
    eastLevels.slice(0, -1).forEach((y, level) =>
      shelfRow(ctx, random, { from: z0, to: z1, y, gap: eastLevels[level + 1] - y - 0.025, along: "z", front: -3.98 })
    )
  );

  // A compact walnut and glass vitrine at the west wall. The closed
  // folio is a symbolic exhibit, not a replica of a particular card.
  // Actual cards and their counts remain on the linked collection page.
  const c = collectorCabinet.cabinet;
  const collectible = ctx.layout.objects.find((entry) => entry.id === "collector-cabinet").collection;
  const deck = addVitrine(ctx, [c.x, c.z], { size: c.size, height: c.height, hood: c.hood });
  kit.box(m.darkWood, [c.size - 0.11, 0.024, c.size - 0.11], [c.x, deck + 0.012, c.z]);
  // An archival folio stands on its edge. Neutral linen, no invented card art.
  kit.box(m.leather, [0.105, 0.32, 0.45], [c.x - 0.1, deck + 0.185, c.z], null, { bevel: 0.005 });
  kit.box(m.paper, [0.035, 0.29, 0.41], [c.x - 0.03, deck + 0.185, c.z]);
  kit.box(m.leather, [0.012, 0.32, 0.45], [c.x - 0.005, deck + 0.185, c.z], null, { bevel: 0.003 });
  kit.box(m.brassDull, [0.008, 0.008, 0.30], [c.x + 0.003, deck + 0.30, c.z]);
  addPlacard(ctx, {
    size: [0.36, 0.21], position: [c.x + 0.004, deck + 0.18, c.z], rotation: [0, FACE.west, 0], width: 440,
    content: { eyebrow: "Personal collection", title: collectible.caption, lines: ["Pokémon · Courtyard"], ground: "#efe9dc" },
  });
  addPlacard(ctx, {
    size: [0.55, 0.19], position: [c.x + c.size / 2 + 0.002, 0.70, c.z], rotation: [0, FACE.west, 0], width: 480,
    content: { eyebrow: "Library · Personal collection", title: collectible.title, lines: ["Open to find the collection"] },
  });

  // The reading table and what is on it.
  addJuteRug(ctx, [-7, -4.62], [3.7, 2.6]);
  addRug(ctx, [-7, -4.62], [3.4, 1.94], "ushak-library", true);
  addTable(ctx, { top: m.tableWalnut, legs: m.darkWood, center: [-7, -4.625], size: [1.9, 1.15], height: 0.76, thickness: 0.05, legSize: 0.07 });
  addBentChair(ctx, [-8.3, -4.62], -Math.PI / 2, { wood: m.walnut });
  addBentChair(ctx, [-5.7, -4.62], Math.PI / 2, { wood: m.walnut });

  // A banker's lamp at the far end of the table, its pool of light on the
  // papers.
  const banker = addBankerLamp(ctx, [-7.72, 0.76, -5.0], -2.05, { glass: ctx.bankerGlass });
  dyn.bankerLight = accentLight(ctx, new PointLight(0xffd29a, 1.6, 2.6, 2));
  dyn.bankerLight.position.set(banker[0], banker[1] - 0.04, banker[2]);

  // Location Is a Dynamic Variable: three bound preprints, squared up.
  [0, 1, 2].forEach((index) =>
    kit.box(index === 1 ? m.card : m.paper, [0.22, 0.012, 0.3], [-7.55 + index * 0.006, 0.766 + index * 0.012, -4.42 + index * 0.004], [0, 0.08 - index * 0.05, 0])
  );
  addPlacard(ctx, {
    size: [0.21, 0.29],
    position: [-7.538, 0.803, -4.412],
    rotation: [-Math.PI / 2, 0.02, 0],
    width: 300,
    content: {
      eyebrow: "Preprint · Zenodo",
      title: "Location Is a Dynamic Variable",
      lines: ["Christopher Woodyard", "Not peer reviewed."],
    },
  });

  // The research notebook, open.
  kit.box(m.leather, [0.42, 0.01, 0.28], [-6.95, 0.765, -4.4]);
  addLabel(ctx, {
    size: [0.4, 0.26],
    position: [-6.95, 0.772, -4.4],
    rotation: [-Math.PI / 2, 0, 0],
    width: 640,
    draw: (context, { width, height, fonts, wrap }) => {
      context.fillStyle = "#ece6d6";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "rgba(0,0,0,0.25)";
      context.fillRect(width / 2 - 1, 0, 2, height);
      context.strokeStyle = "rgba(60,90,120,0.18)";
      for (let y = 40; y < height; y += 22) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }
      context.fillStyle = "#1c2420";
      context.font = `600 22px ${fonts.body}`;
      let y = 54;
      wrap("Does shared mathematical vocabulary cause unsupported provenance links?", width / 2 - 50).forEach((line) => {
        context.fillText(line, 24, y);
        y += 26;
      });
      context.fillStyle = "#7a2f22";
      context.font = `700 20px ${fonts.mono}`;
      context.fillText("NOT TESTED", width / 2 + 24, 60);
      context.fillStyle = "#1c2420";
      context.font = `400 17px ${fonts.body}`;
      y = 96;
      wrap("Negative control: two works sharing keywords, no cited relationship.", width / 2 - 50).forEach((line) => {
        context.fillText(line, width / 2 + 24, y);
        y += 22;
      });
    },
  });
  kit.cylinder(m.brassDull, { radius: 0.004, height: 0.15, segments: 6 }, [-6.82, 0.775, -4.28], [0, -0.6, Math.PI / 2]);

  // Resonant Intelligence, closed, its title on the cover.
  kit.box(m.ebony, [0.2, 0.035, 0.27], [-6.38, 0.777, -4.42], [0, -0.1, 0]);
  addPlacard(ctx, {
    size: [0.18, 0.25],
    position: [-6.38, 0.7955, -4.42],
    rotation: [-Math.PI / 2, -0.1, 0],
    width: 300,
    content: { eyebrow: "Manuscript", title: "Resonant Intelligence", lines: [ctx.practice.epigraph.source], ground: "#0c0f0e", ink: "#f2fbf7", accent: "#e7b85e" },
  });

  // A manila folder of preprints, fanned.
  [0, 1, 2, 3].forEach((index) =>
    kit.box(m.paper, [0.21, 0.004, 0.29], [-7 + index * 0.018, 0.764 + index * 0.004, -4.88 - index * 0.01], [0, -0.25 + index * 0.1, 0])
  );
  kit.box(m.card, [0.24, 0.006, 0.31], [-7.02, 0.762, -4.87], [0, -0.2, 0]);

  // The lectern, with Life of a Line open on it.
  const lectern = { x: -5, z: -6.91 };
  kit.box(m.darkWood, [0.5, 0.06, 0.42], [lectern.x, 0.03, lectern.z]);
  kit.box(m.darkWood, [0.1, 1.0, 0.1], [lectern.x, 0.53, lectern.z]);
  kit.box(m.darkWood, [0.58, 0.04, 0.44], [lectern.x, 1.06, lectern.z], [0.32, 0, 0]);
  kit.box(m.darkWood, [0.58, 0.04, 0.03], [lectern.x, 0.99, lectern.z + 0.21], [0.32, 0, 0]);
  const lifeOfALine = workById(ctx, "life-of-a-line");
  addLabel(ctx, {
    size: [0.46, 0.3],
    position: [lectern.x, 1.088, lectern.z - 0.005],
    rotation: [-Math.PI / 2 + 0.32, 0, 0],
    width: 720,
    draw: (context, { width, height, fonts, wrap }) => {
      context.fillStyle = "#efe9dc";
      context.fillRect(0, 0, width, height);
      const gutter = context.createLinearGradient(width / 2 - 30, 0, width / 2 + 30, 0);
      gutter.addColorStop(0, "rgba(0,0,0,0)");
      gutter.addColorStop(0.5, "rgba(0,0,0,0.28)");
      gutter.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = gutter;
      context.fillRect(width / 2 - 30, 0, 60, height);
      context.fillStyle = "#151a17";
      context.textAlign = "center";
      context.font = `700 40px ${fonts.display}`;
      context.fillText(lifeOfALine.title, width / 4, height * 0.42);
      context.font = `400 20px ${fonts.body}`;
      context.fillText(`Christopher Woodyard · ${lifeOfALine.year}`, width / 4, height * 0.56);
      context.textAlign = "left";
      context.font = `400 19px ${fonts.body}`;
      let y = height * 0.3;
      wrap(lifeOfALine.body + " The poems are in the paperback, not here.", width / 2 - 90).forEach((line) => {
        context.fillText(line, width / 2 + 45, y);
        y += 27;
      });
    },
  });

  // The reading corner: an armchair and the lamp.
  addTubChair(ctx, [-9.1, -8.1], -2.36, { fabric: m.fabricOlive });
  addOttoman(ctx, [-8.35, -7.55], { fabric: m.fabricOlive, radius: 0.24, height: 0.38 });
  const lampX = -9.4;
  const lampZ = -7.1;
  kit.cylinder(m.iron, { radius: 0.16, height: 0.025 }, [lampX, 0.012, lampZ]);
  kit.cylinder(m.brass, { radius: 0.012, height: 1.36, segments: 8 }, [lampX, 0.7, lampZ]);
  const shadeMaterial = new MeshStandardMaterial({
    color: 0xd8cdb5,
    roughness: 0.9,
    side: DoubleSide,
    emissive: new Color(0xffc98a),
    emissiveIntensity: 0,
  });
  // Accordion-folded parchment, bound at each edge with a narrow brass hoop.
  const folds = 40;
  const shadeGeometry = new CylinderGeometry(0.17, 0.235, 0.27, folds * 2, 1, true);
  const paper = shadeGeometry.attributes.position;
  for (let i = 0; i < paper.count; i++) {
    const pleat = (i % (folds * 2 + 1)) % 2 ? 0.945 : 1;
    paper.setXYZ(i, paper.getX(i) * pleat, paper.getY(i), paper.getZ(i) * pleat);
  }
  shadeGeometry.computeVertexNormals();
  shadeMaterial.flatShading = true;
  for (const [height, radius] of [[1.595, 0.166], [1.325, 0.23]]) {
    kit.torus(m.brassDull, { radius, tube: 0.004, segments: 64, tubeSegments: 6 },
      [lampX, height, lampZ], [Math.PI / 2, 0, 0]);
  }
  const shade = new Mesh(shadeGeometry, shadeMaterial);
  shade.position.set(lampX, 1.46, lampZ);
  shade.castShadow = true;
  ctx.scene.add(shade);
  const lampLight = new PointLight(0xffc488, 0, 5.5, 2);
  lampLight.position.set(lampX, 1.42, lampZ);
  ctx.scene.add(lampLight);
  const lampGlow = addGlow(ctx, [lampX, 1.42, lampZ], { color: 0xffc98a, size: 0.9, opacity: 0 });
  dyn.lamp = { light: lampLight, glow: lampGlow, shade: shadeMaterial, level: 0, target: 0 };

  // The provenance board above the chair: index cards for every work that
  // keeps its receipts, joined by one thread. In the dark it is only paper.
  const provenance = ctx.practice.threads.find((thread) => thread.id === "provenance");
  const boardX = -9.985;
  kit.box(m.card, [0.02, 1.0, 1.7], [boardX, 2.08, -7.6]);
  const cards = provenance.works.map((id, index) => {
    const work = workById(ctx, id);
    const column = index % 3;
    const row = Math.floor(index / 3);
    const z = -8.15 + column * 0.55 + (row ? 0.12 : 0);
    const y = 2.36 - row * 0.5;
    addPlacard(ctx, {
      size: [0.36, 0.22],
      position: [boardX + 0.016, y, z],
      rotation: [0, FACE.west, (random() - 0.5) * 0.06],
      width: 360,
      content: { eyebrow: channelById(ctx, work.channel).title, title: work.title, lines: [work.evidence[0].label] },
    });
    kit.sphere(m.brass, { radius: 0.008, segments: 6 }, [boardX + 0.03, y + 0.09, z]);
    return [boardX + 0.032, y + 0.09, z];
  });
  const threadMaterial = new MeshBasicMaterial({ color: 0x3a2c18, toneMapped: false });
  const threadGeometry = new BufferGeometry().setFromPoints(cards.map(([x, y, z]) => new Vector3(x, y, z)));
  const thread = new Line(threadGeometry, threadMaterial);
  ctx.scene.add(thread);
  const caption = addPlacard(ctx, {
    size: [0.62, 0.15],
    position: [boardX + 0.016, 1.68, -7.6],
    rotation: [0, FACE.west, 0],
    width: 620,
    content: { eyebrow: "Provenance", title: provenance.question, lines: [], ground: "#efe9dc" },
  });
  caption.visible = false;
  dyn.provenance = { threadMaterial, caption };

  // The claim the preprints test, on the wall between the windows.
  const writing = channelById(ctx, "writing").artifact;
  kit.box(m.darkWood, [0.04, 0.84, 1.24], [-9.98, 1.72, -4.3]);
  addLabel(ctx, {
    size: [1.16, 0.76],
    position: [-9.955, 1.72, -4.3],
    rotation: [0, FACE.west, 0],
    width: 900,
    draw: (context, { width, height, fonts, wrap }) => {
      context.fillStyle = "#f2fbf7";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#050806";
      context.font = `800 64px ${fonts.display}`;
      let y = 150;
      wrap(`“${writing.text}”`, width - 140).forEach((line) => {
        context.fillText(line, 70, y);
        y += 76;
      });
      context.fillStyle = "#7a5a16";
      context.font = `600 22px ${fonts.mono}`;
      context.fillText(writing.source.toUpperCase(), 70, height - 70);
    },
  });
}

/* ---------------------------------------------------------------- workbench */

// A worked sheet clipped to a small drafting board. The same points power
// the visitor's interactive reconstruction; no animated mesh or extra light.
function addCompassStudy(ctx, benchTop) {
  const object = ctx.layout.objects.find((entry) => entry.id === "compass-study");
  const [x, , z] = object.anchor;
  const yaw = Math.PI + 0.065;
  const drafting = ctx.kit.at([x, benchTop, z], yaw);
  const { m } = ctx;
  drafting.box(m.darkWood, [0.45, 0.016, 0.56], [0, 0.008, 0]);
  const mesh = addLabel(ctx, {
    size: [0.404, 0.511],
    position: drafting.place([0.004, 0.017, 0.008]),
    rotation: [-Math.PI / 2, 0, yaw],
    width: 384,
    draw(context, { width, height }) {
      const px = width * 0.49;
      const py = height * 0.5;
      const scale = width * 0.335;
      const { vertices } = compassStudy();
      const position = ({ x: u, y: v }) => [px + u * scale, py + v * scale];

      context.fillStyle = "#e4d5b4";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#574a3320";
      context.lineWidth = 1;
      context.beginPath();
      for (let x = 18; x < width - 14; x += 13) {
        context.moveTo(x, 14);
        context.lineTo(x, height - 16);
      }
      for (let y = 14; y < height - 15; y += 13) {
        context.moveTo(16, y);
        context.lineTo(width - 14, y);
      }
      context.stroke();

      // The faint compass sweep from the first puncture, clipped to the
      // drawing field, explains the first step without decorating the board.
      const start = position(vertices[0]);
      context.save();
      context.beginPath();
      context.rect(20, 72, width - 40, height - 144);
      context.clip();
      context.strokeStyle = "#8a553f";
      context.lineWidth = 1.3;
      context.setLineDash([4, 5]);
      context.beginPath();
      context.arc(...start, scale, Math.PI / 8, Math.PI * 7 / 8);
      context.stroke();
      context.restore();

      context.strokeStyle = "#57543d";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(px, py, scale, 0, 2 * Math.PI);
      context.stroke();
      context.strokeStyle = "#3b5349";
      context.lineWidth = 2.8;
      context.beginPath();
      vertices.forEach((vertex, index) => {
        if (index) context.lineTo(...position(vertex));
        else context.moveTo(...position(vertex));
      });
      context.closePath();
      context.stroke();
      context.fillStyle = "#473828";
      [...vertices, { x: 0, y: 0 }].forEach((vertex) => {
        context.beginPath();
        context.arc(...position(vertex), 3.5, 0, 2 * Math.PI);
        context.fill();
      });

      context.font = "italic 35px Georgia, serif";
      context.fillText("Compass study", 29, 62);
      context.fillStyle = "#694b36";
      context.font = "italic 21px Georgia, serif";
      context.fillText("Six steps · one radius", 29, height - 38);
    },
  });
  mesh.name = "Compass study · Euclid IV.15";
  // A brass clip and a divider laid beside the board, batched with the room.
  drafting.box(m.brassDull, [0.074, 0.012, 0.024], [0, 0.023, -0.262]);
  const pivot = [-0.218, 0.038, -0.235];
  drafting.tube(m.brass, [pivot, [-0.249, 0.023, -0.14], [-0.257, 0.009, -0.083]], { radius: 0.004, segments: 5 });
  drafting.tube(m.brass, [pivot, [-0.195, 0.035, -0.136], [-0.172, 0.019, -0.068]], { radius: 0.004, segments: 5 });
  drafting.sphere(m.brassDull, { radius: 0.011, segments: 8 }, pivot);
}

function buildWorkbench(ctx, dyn) {
  const { kit, m } = ctx;
  // The long bench under the west window.
  const benchTop = 0.88;
  kit.box(m.oak, [0.86, 0.06, 6.6], [-9.55, benchTop - 0.03, 4.5]);
  [1.3, 3.4, 5.6, 7.7].forEach((z) => {
    kit.box(m.steel, [0.05, benchTop - 0.06, 0.05], [-9.2, (benchTop - 0.06) / 2, z]);
    kit.box(m.steel, [0.05, benchTop - 0.06, 0.05], [-9.92, (benchTop - 0.06) / 2, z]);
  });
  kit.box(m.steel, [0.7, 0.03, 6.4], [-9.55, 0.24, 4.5]);
  // Drawers under one end.
  kit.box(m.darkWood, [0.7, 0.5, 1.4], [-9.58, 0.53, 6.9]);
  [0.4, 0.62].forEach((y) => kit.box(m.brass, [0.012, 0.02, 0.18], [-9.225, y, 6.9]));

  // Signal generator and oscilloscope.
  kit.box(m.plastic, [0.36, 0.2, 0.42], [-9.55, benchTop + 0.1, 1.95]);
  kit.box(m.plastic, [0.4, 0.3, 0.5], [-9.55, benchTop + 0.15, 2.62]);
  kit.box(m.aluminium, [0.012, 0.28, 0.48], [-9.348, benchTop + 0.15, 2.62]);
  const scope = createScreen(512, 352);
  const scopeMesh = new Mesh(
    new PlaneGeometry(0.3, 0.206),
    asSource(ctx, new MeshBasicMaterial({ map: scope.texture, toneMapped: false }))
  );
  scopeMesh.position.set(-9.34, benchTop + 0.17, 2.58);
  scopeMesh.rotation.y = FACE.west;
  coverGlass(scopeMesh, ctx.m.screenGlass);
  ctx.scene.add(scopeMesh);
  dyn.scope = { screen: scope, mesh: scopeMesh };
  // The generator's frequency knob turns with its setting.
  const knobGroup = new Group();
  knobGroup.position.set(-9.33, benchTop + 0.1, 1.95);
  const knobBody = part(new CylinderGeometry(0.045, 0.05, 0.03, 28), m.aluminium);
  knobBody.rotation.z = Math.PI / 2;
  knobGroup.add(knobBody);
  const pointer = part(new BoxGeometry(0.006, 0.006, 0.036), m.mint, [0.016, 0, 0.016], { shadow: false });
  knobGroup.add(pointer);
  ctx.scene.add(knobGroup);
  dyn.generatorKnob = knobGroup;
  // The instruments' faces: a column of controls beside the scope's screen,
  // a row of soft keys under it, the generator's small knobs and its
  // terminals, and rubber feet under both.
  for (let index = 0; index < 5; index += 1) {
    kit.cylinder(index % 2 ? m.aluminium : m.plastic, { radius: 0.011, height: 0.014, segments: 16 }, [-9.338, benchTop + 0.07 + index * 0.042, 2.81], [0, 0, Math.PI / 2]);
  }
  for (let index = 0; index < 6; index += 1) {
    kit.box(m.ivory, [0.008, 0.012, 0.034], [-9.341, benchTop + 0.045, 2.45 + index * 0.05]);
  }
  [[2.06, 0.15], [2.12, 0.15], [1.84, 0.06], [1.84, 0.13]].forEach(([z, y], index) =>
    kit.cylinder(index < 2 ? m.brass : m.aluminium, { radius: index < 2 ? 0.008 : 0.012, height: 0.014, segments: 14 }, [-9.362, benchTop + y, z], [0, 0, Math.PI / 2])
  );
  addLabel(ctx, {
    size: [0.12, 0.04],
    position: [-9.366, benchTop + 0.155, 1.86],
    rotation: [0, FACE.west, 0],
    width: 192,
    glow: true,
    source: 0.12,
    draw: (context, { width, height, fonts }) => {
      context.fillStyle = "#071009";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#e7b85e";
      context.font = `600 ${Math.round(height * 0.62)}px ${fonts.mono}`;
      context.textBaseline = "middle";
      context.fillText("GEN", 10, height / 2);
    },
  });
  [[1.78, 2.12], [2.4, 2.84]].forEach(([z0, z1]) =>
    [z0, z1].forEach((z) => [-9.7, -9.4].forEach((x) => kit.box(m.rubber, [0.03, 0.01, 0.03], [x, benchTop + 0.005, z])))
  );
  // An anti-static mat along the working stretch of the bench.
  kit.box(m.feltDark, [0.62, 0.004, 1.9], [-9.5, benchTop + 0.002, 3.3], null, { bevel: 0 });
  // A bench power supply with its two read-outs.
  kit.box(m.plastic, [0.24, 0.14, 0.26], [-9.6, benchTop + 0.07, 1.42]);
  kit.box(m.aluminium, [0.006, 0.13, 0.25], [-9.478, benchTop + 0.07, 1.42]);
  [1.36, 1.48].forEach((z) => {
    addLabel(ctx, {
      size: [0.09, 0.035],
      position: [-9.474, benchTop + 0.105, z],
      rotation: [0, FACE.west, 0],
      width: 160,
      glow: true,
      source: 0.12,
      draw: (context, { width, height, fonts }) => {
        context.fillStyle = "#0a0806";
        context.fillRect(0, 0, width, height);
        context.fillStyle = "#e7b85e";
        context.font = `600 ${Math.round(height * 0.7)}px ${fonts.mono}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(z < 1.4 ? "OFF" : "0.00", width / 2, height / 2);
      },
    });
    kit.cylinder(m.aluminium, { radius: 0.013, height: 0.016, segments: 16 }, [-9.47, benchTop + 0.04, z], [0, 0, Math.PI / 2]);
  });

  // Probe leads from generator to scope.
  kit.tube(m.amber, [[-9.36, benchTop + 0.06, 2.06], [-9.2, benchTop + 0.02, 2.2], [-9.25, benchTop + 0.03, 2.42], [-9.35, benchTop + 0.07, 2.5]], { radius: 0.004 });
  kit.tube(m.rubber, [[-9.36, benchTop + 0.05, 2.1], [-9.1, benchTop + 0.01, 2.3], [-9.3, benchTop + 0.02, 2.55], [-9.35, benchTop + 0.06, 2.75]], { radius: 0.004 });

  // An architect's lamp clamped to the bench, lighting the instruments.
  kit.box(m.iron, [0.06, 0.05, 0.08], [-9.86, benchTop + 0.025, 3.25]);
  kit.cylinder(m.iron, { radius: 0.008, height: 0.5, segments: 8 }, [-9.78, benchTop + 0.27, 3.25], [0, 0, -0.25]);
  kit.cylinder(m.iron, { radius: 0.008, height: 0.46, segments: 8 }, [-9.55, benchTop + 0.58, 3.12], [0.35, 0, -1.1]);
  kit.cylinder(m.iron, { radius: 0.035, radiusTop: 0.085, height: 0.14, segments: 20, open: true }, [-9.32, benchTop + 0.6, 2.98], [0.6, 0, 0.9]);
  dyn.benchLight = accentLight(ctx, new PointLight(0xffd7a8, 2.0, 4.5, 2));
  dyn.benchLight.position.set(-9.3, benchTop + 0.5, 2.92);
  addGlow(ctx, [-9.3, benchTop + 0.55, 2.95], { color: 0xffd7a8, size: 0.28, opacity: 0.45 });

  // Shelves over the bench: parts drawers, boxes, a spool of wire.
  [[1.3, 3.1, 1.78], [5.9, 7.8, 2.36]].forEach(([z0, z1, y]) => {
    kit.box(m.oak, [0.32, 0.03, z1 - z0], [-9.84, y, (z0 + z1) / 2]);
    [z0 + 0.1, z1 - 0.1].forEach((z) => kit.box(m.iron, [0.25, 0.02, 0.02], [-9.87, y - 0.04, z], [0, 0, 0.6]));
  });
  addLedStrip(ctx, { center: [-9.955, 1.757, 2.2], facing: FACE.west, length: 1.7 });
  addWash(ctx, { center: [-10, 1.36, 2.2], facing: FACE.west, size: [2.1, 0.8], strength: 0.5 });
  addLedStrip(ctx, { center: [-9.955, 2.337, 6.85], facing: FACE.west, length: 1.8 });
  addWash(ctx, { center: [-10, 1.99, 6.85], facing: FACE.west, size: [2.2, 0.7], strength: 0.42 });
  for (let index = 0; index < 4; index += 1) {
    const z = 1.45 + index * 0.4;
    kit.box(m.plastic, [0.26, 0.18, 0.32], [-9.84, 1.885, z]);
    for (let row = 0; row < 3; row += 1) kit.box(row % 2 ? m.paper : m.card, [0.005, 0.04, 0.12], [-9.708, 1.83 + row * 0.055, z]);
  }
  [[6.1, 0.24, m.card], [6.55, 0.18, m.darkWood], [7.0, 0.3, m.card], [7.5, 0.16, m.plastic]].forEach(([z, height, material]) =>
    kit.box(material, [0.26, height, 0.34], [-9.84, 2.375 + height / 2, z])
  );
  kit.cylinder(m.brass, { radius: 0.06, height: 0.07, segments: 20 }, [-9.5, benchTop + 0.035, 5.25]);
  kit.cylinder(m.darkWood, { radius: 0.066, height: 0.008, segments: 20 }, [-9.5, benchTop + 0.075, 5.25]);
  kit.box(m.amber, [0.07, 0.12, 0.025], [-9.42, benchTop + 0.06, 3.7], [0, 0.3, 0]);

  // A tuning fork on its resonator box.
  kit.box(m.oak, [0.12, 0.1, 0.26], [-9.45, benchTop + 0.05, 4.5]);
  kit.box(m.darkWood, [0.02, 0.07, 0.06], [-9.45, benchTop + 0.05, 4.5]);
  const fork = new Group();
  fork.position.set(-9.45, benchTop + 0.1, 4.5);
  fork.add(part(new CylinderGeometry(0.006, 0.006, 0.06, 10), m.aluminium, [0, 0.03, 0]));
  fork.add(part(new BoxGeometry(0.02, 0.012, 0.03), m.aluminium, [0, 0.066, 0]));
  const prongs = [-1, 1].map((side) => {
    const prong = part(new BoxGeometry(0.008, 0.16, 0.008), m.aluminium, [0, 0.15, side * 0.012]);
    fork.add(prong);
    return prong;
  });
  ctx.scene.add(fork);
  kit.cylinder(m.oak, { radius: 0.009, height: 0.18, segments: 8 }, [-9.32, benchTop + 0.012, 4.72], [Math.PI / 2, 0.4, 0]);
  kit.sphere(m.rubber, { radius: 0.02, segments: 10 }, [-9.36, benchTop + 0.015, 4.8]);
  dyn.fork = { group: fork, prongs, energy: 0 };

  // CIRCLE: its polygraph on the wall, and a board on the bench.
  const circle = channelById(ctx, "instruments").artifact;
  const circleWidth = 1.28;
  addFramedImage(ctx, {
    src: circle.src,
    size: [circleWidth, circleWidth * (circle.height / circle.width)],
    position: [-9.97, 1.72, 6.8],
    facing: FACE.west,
    frame: m.steel,
    lift: 0.3,
  });
  kit.box(ctx.pcb, [0.2, 0.012, 0.3], [-9.5, benchTop + 0.006, 6.75], [0, 0.15, 0]);
  [[-0.03, 0.05], [0.04, -0.06], [-0.05, -0.08], [0.05, 0.08]].forEach(([dx, dz], index) =>
    kit.box(index % 2 ? m.ebony : m.aluminium, [0.04, 0.012, 0.03 + index * 0.01], [-9.5 + dx, benchTop + 0.018, 6.75 + dz], [0, 0.15, 0])
  );
  kit.tube(m.rubber, [[-9.42, benchTop + 0.01, 6.6], [-9.3, benchTop + 0.01, 6.4], [-9.4, benchTop + 0.01, 6.2], [-9.36, benchTop + 0.03, 6.05]], { radius: 0.005 });
  kit.box(m.rubber, [0.06, 0.02, 0.1], [-9.36, benchTop + 0.02, 6.0]);
  addPlacard(ctx, {
    size: [0.3, 0.17],
    position: [-9.2, benchTop + 0.001, 7.2],
    rotation: [-Math.PI / 2, FACE.west, 0],
    width: 360,
    content: { eyebrow: "CIRCLE · " + statusLine(workById(ctx, "circle")), title: "Simulated. No person has been connected.", lines: [] },
  });

  // The south bench: the DRR lead–lag study, pinned up; the R.A.I.N. box.
  kit.box(m.oak, [4, 0.06, 0.8], [-6.6, benchTop - 0.03, 8.6]);
  [-8.45, -6.6, -4.75].forEach((x) => {
    kit.box(m.steel, [0.05, benchTop - 0.06, 0.05], [x, (benchTop - 0.06) / 2, 8.25]);
    kit.box(m.steel, [0.05, benchTop - 0.06, 0.05], [x, (benchTop - 0.06) / 2, 8.95]);
  });
  const drr = workById(ctx, "drr");
  addLabel(ctx, {
    size: [0.84, 0.6],
    position: [-7.6, 1.56, 8.975],
    rotation: [0, FACE.south, 0.012],
    width: 840,
    draw: (context, { width, height, fonts, wrap }) => {
      context.fillStyle = "#f4f6f2";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#1a201d";
      context.font = `700 30px ${fonts.display}`;
      context.fillText(drr.title, 40, 64);
      context.font = `500 19px ${fonts.mono}`;
      context.fillStyle = "#3a433f";
      context.fillText("Illustrative traces · docs/whitened-rooting.md", 40, 100);
      // A plotted lead–lag series, drawn as what it is: a diagnostic.
      context.strokeStyle = "#2e6b55";
      context.lineWidth = 2;
      context.beginPath();
      for (let x = 0; x <= width - 80; x += 4) {
        const y = 250 + Math.sin(x * 0.035) * 46 + Math.sin(x * 0.11) * 12;
        if (x === 0) context.moveTo(40 + x, y);
        else context.lineTo(40 + x, y);
      }
      context.stroke();
      context.strokeStyle = "#b07a2a";
      context.beginPath();
      for (let x = 0; x <= width - 80; x += 4) {
        const y = 270 + Math.sin(x * 0.035 - 0.9) * 40;
        if (x === 0) context.moveTo(40 + x, y);
        else context.lineTo(40 + x, y);
      }
      context.stroke();
      context.fillStyle = "#1a201d";
      context.font = `600 22px ${fonts.mono}`;
      const lines = wrap(drr.detail, width - 80);
      lines.forEach((line, i) => context.fillText(line, 40, height - 64 - (lines.length - 1 - i) * 32));
    },
  });
  [[-7.95, 1.82], [-7.25, 1.82]].forEach(([x, y]) => kit.sphere(m.brass, { radius: 0.01, segments: 6 }, [x, y, 8.965]));

  // At the west end of the south bench, a monitor on an arm shows the plate's
  // mode table: the first twelve modes of the same equation the plate in the
  // middle of the room is driven by, each with its nodal pattern.
  kit.box(m.iron, [0.06, 0.02, 0.1], [-8.42, benchTop + 0.01, 8.85]);
  kit.cylinder(m.iron, { radius: 0.012, height: 0.42, segments: 10 }, [-8.42, benchTop + 0.22, 8.85]);
  kit.box(m.plastic, [0.66, 0.42, 0.03], [-8.42, benchTop + 0.5, 8.8], [0.08, Math.PI, 0], { bevel: 0.008 });
  addLabel(ctx, {
    size: [0.63, 0.39],
    position: [-8.42, benchTop + 0.5, 8.783],
    rotation: [-0.08, Math.PI, 0],
    width: 640,
    glow: true,
    source: 0.12,
    draw: (context, { width, height, fonts }) => {
      context.fillStyle = "#060a09";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#f2fbf7";
      context.font = `600 20px ${fonts.mono}`;
      context.fillText("RESONANCE PLATE · MODE TABLE", 22, 34);
      context.fillStyle = "#e7b85e";
      context.font = `500 14px ${fonts.mono}`;
      context.fillText("MODEL · cos(nπu)cos(mπv) − cos(mπu)cos(nπv)", 22, 56);
      const cell = 64;
      const pixels = 32;
      instruments.CHLADNI_MODES.slice(0, 12).forEach((mode, index) => {
        const column = index % 6;
        const row = Math.floor(index / 6);
        const ox = 26 + column * (cell + 36);
        const oy = 78 + row * (cell + 48);
        for (let py = 0; py < pixels; py += 1) {
          for (let px = 0; px < pixels; px += 1) {
            const value = instruments.chladni(mode.m, mode.n, (px / (pixels - 1)) * 2 - 1, (py / (pixels - 1)) * 2 - 1);
            const line = Math.max(0, 1 - Math.abs(value) * 4);
            context.fillStyle = `rgba(241,230,204,${0.08 + line * 0.85})`;
            context.fillRect(ox + px * 2, oy + py * 2, 2, 2);
          }
        }
        context.fillStyle = "#89f2c2";
        context.font = `500 13px ${fonts.mono}`;
        context.fillText(`(${mode.m},${mode.n}) ${mode.frequency} Hz`, ox - 4, oy + cell + 18);
      });
    },
  });
  // Beside it, a small rack case of instruments, lids closed.
  kit.box(m.plastic, [0.5, 0.26, 0.4], [-7.0, benchTop + 0.13, 8.66], null, { bevel: 0.012 });
  [0.07, 0.15, 0.23].forEach((y, index) => {
    kit.box(index === 1 ? m.aluminium : m.steel, [0.46, 0.07, 0.006], [-7.0, benchTop + y, 8.457]);
    [-0.17, -0.12, 0.12, 0.17].forEach((dx) => kit.cylinder(m.aluminium, { radius: 0.008, height: 0.01, segments: 10 }, [-7.0 + dx, benchTop + y, 8.452], [Math.PI / 2, 0, 0]));
  });
  [-7.12, -6.95].forEach((x, index) =>
    kit.box(index ? m.amber : m.mint, [0.012, 0.006, 0.004], [x, benchTop + 0.15, 8.452])
  );

  kit.box(m.ebony, [0.36, 0.1, 0.3], [-5.6, benchTop + 0.05, 8.55]);
  kit.box(m.steel, [0.3, 0.004, 0.24], [-5.6, benchTop + 0.102, 8.55]);
  const led = part(new BoxGeometry(0.012, 0.012, 0.004), new MeshBasicMaterial({ color: 0xe7b85e, toneMapped: false }), [-5.48, benchTop + 0.05, 8.398], { shadow: false });
  ctx.scene.add(led);
  dyn.rainLed = led;
  addPlacard(ctx, {
    size: [0.34, 0.2],
    position: [-5.6, benchTop + 0.104, 8.55],
    rotation: [-Math.PI / 2, Math.PI, 0],
    width: 400,
    content: { eyebrow: "R.A.I.N. Lab · local-first", title: workById(ctx, "rain").question, lines: [], ground: "#0c0f0e", ink: "#f2fbf7", accent: "#e7b85e" },
  });
  addCompassStudy(ctx, benchTop);
  addStool(ctx, [-8.4, 3.4]);
  addStool(ctx, [-6.6, 7.7], { height: 0.66 });

  // The resonance plate on its stand, sand and all.
  const plate = { x: -6.6, z: 4.6, y: 0.96, half: 0.42 };
  kit.cylinder(m.iron, { radius: 0.3, height: 0.03 }, [plate.x, 0.015, plate.z]);
  kit.cylinder(m.steel, { radius: 0.03, height: 0.82, segments: 12 }, [plate.x, 0.44, plate.z]);
  kit.cylinder(m.iron, { radius: 0.08, height: 0.1, segments: 20 }, [plate.x, 0.88, plate.z]);
  // Painted black, the way demonstration plates are, so the sand shows.
  kit.box(m.ebony, [plate.half * 2, 0.006, plate.half * 2], [plate.x, plate.y - 0.003, plate.z]);
  kit.box(m.aluminium, [plate.half * 2 + 0.012, 0.004, plate.half * 2 + 0.012], [plate.x, plate.y - 0.007, plate.z]);
  kit.tube(m.rubber, [[plate.x, 0.86, plate.z + 0.05], [plate.x + 0.3, 0.5, plate.z + 0.2], [plate.x + 0.5, 0.02, plate.z + 0.25], [-9.2, 0.02, 2.2], [-9.4, 0.85, 2.0]], { radius: 0.007, segments: 48 });
  // A small brass board on a bracket, within the plate's existing reach.
  // The interactive lead lives in the plate panel, including without WebGL.
  const boardZ = plate.z - 0.47;
  kit.box(m.iron, [0.045, 0.047, 0.47], [plate.x, 0.81, plate.z - 0.24]);
  kit.box(m.ebony, [0.34, 0.047, 0.14], [plate.x, 0.846, boardZ]);
  kit.box(m.brassDull, [0.32, 0.009, 0.125], [plate.x, 0.873, boardZ]);
  [-0.103, 0.103].forEach((x) => {
    kit.cylinder(m.brass, { radius: 0.023, height: 0.009, segments: 12 }, [plate.x + x, 0.882, boardZ]);
    kit.cylinder(m.ebony, { radius: 0.012, height: 0.003, segments: 12 }, [plate.x + x, 0.888, boardZ]);
  });
  kit.tube(m.rubber, [[plate.x - 0.103, 0.895, boardZ], [plate.x - 0.038, 0.899, boardZ + 0.045],
    [plate.x + 0.035, 0.899, boardZ + 0.038]], { radius: 0.005, segments: 10 });
  kit.box(m.brass, [0.026, 0.012, 0.012], [plate.x + 0.042, 0.899, boardZ + 0.038], [0, 0.38, 0]);

  const count = ctx.tier.plateParticles;
  const grains = scatterGrains(count, createRandom(432));
  const geometry = new BufferGeometry();
  // Float32BufferAttribute copies its input, so write through the
  // attribute's own array.
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  const positions = geometry.attributes.position.array;
  const grainMaterial = new PointsMaterial({ color: 0xf1e6cc, size: 0.0075, sizeAttenuation: true });
  const points = new Points(geometry, grainMaterial);
  points.position.set(plate.x, plate.y + 0.002, plate.z);
  points.frustumCulled = false;
  ctx.scene.add(points);
  dyn.plate = { points, grains, positions, geometry, half: plate.half, capacity: count };

  // Open steel shelving by the Hall door: instrument cases, cable reels,
  // archive boxes, a spare scope under a dust cover.
  const rackX = -4.17;
  const rackZ = 0.37;
  [[-0.52, -0.22], [0.52, -0.22], [-0.52, 0.22], [0.52, 0.22]].forEach(([dx, dz]) =>
    kit.box(m.iron, [0.03, 2.2, 0.03], [rackX + dx, 1.1, rackZ + dz])
  );
  [0.12, 0.62, 1.12, 1.62, 2.12].forEach((y) => kit.box(m.oak, [1.08, 0.025, 0.46], [rackX, y, rackZ]));
  const fill = createRandom(808);
  [0.12, 0.62, 1.12, 1.62].forEach((y, level) => {
    let along = -0.5;
    while (along < 0.42) {
      const w = 0.14 + fill() * 0.22;
      if (along + w > 0.5) break;
      const h = 0.1 + fill() * 0.28;
      const kind = Math.floor(fill() * 4);
      const material = [m.plastic, m.card, ctx.books[Math.floor(fill() * ctx.books.length)], m.aluminium][kind];
      if (kind === 3 && level === 0) {
        kit.cylinder(m.ebony, { radius: 0.11, height: 0.1, segments: 24 }, [rackX + along + 0.11, y + 0.0625, rackZ], [Math.PI / 2, 0, 0]);
        kit.cylinder(m.amber, { radius: 0.06, height: 0.102, segments: 20 }, [rackX + along + 0.11, y + 0.0625, rackZ], [Math.PI / 2, 0, 0]);
        along += 0.26;
        continue;
      }
      kit.box(material, [w, h, 0.3 + fill() * 0.1], [rackX + along + w / 2, y + 0.0125 + h / 2, rackZ - 0.02]);
      along += w + 0.025;
    }
  });
  kit.box(m.fabricCharcoal, [0.42, 0.26, 0.34], [rackX - 0.24, 2.12 + 0.0125 + 0.13, rackZ], null, { bevel: 0.03 });

  // A pegboard of tools on the cross wall.
  kit.box(m.card, [1.6, 0.9, 0.02], [-5.2, 1.7, 0.135]);
  [[-5.7, 1.85, 0.3], [-5.35, 1.8, 0.24], [-5.0, 1.9, 0.34], [-4.65, 1.78, 0.2]].forEach(([x, y, length], index) => {
    kit.box(index % 2 ? m.steel : m.brassDull, [0.025, length, 0.02], [x, y, 0.16], [0, 0, index % 2 ? 0.1 : -0.05]);
  });
  kit.torus(m.amber, { radius: 0.09, tube: 0.006, segments: 24, tubeSegments: 6 }, [-4.9, 1.45, 0.155], [0, 0, 0]);
}

/* -------------------------------------------------------------- simulations */

function buildSimulationRoom(ctx, dyn) {
  const { kit, m } = ctx;
  const plinthTop = 0.95;
  const dioramas = [
    { id: "pine-gap", z: 2.5 },
    { id: "lop-nur", z: 4.5 },
    { id: "mannahatta", z: 6.5 },
  ];
  dioramas.forEach(({ id, z }) => {
    const work = workById(ctx, id);
    addVitrine(ctx, [6.4, z], { size: 0.6, height: plinthTop, hood: 0.46 });
    kit.box(m.darkWood, [0.52, 0.04, 0.52], [6.4, plinthTop + 0.02, z]);
    addPlacard(ctx, {
      size: [0.4, 0.2],
      position: [6.098, 0.72, z],
      rotation: [0, FACE.east, 0],
      width: 420,
      content: { eyebrow: statusLine(work), title: work.title, lines: [] },
    });
  });
  const base = plinthTop + 0.04;

  // Pine Gap: red ground, two radomes, the road the coffee runs along.
  kit.box(ctx.ochre, [0.5, 0.03, 0.5], [6.4, base + 0.015, 2.5]);
  const dome = new IcosahedronGeometry(0.1, 2);
  kit.add(m.ivory, dome, [6.48, base + 0.11, 2.42]);
  kit.add(m.ivory, new IcosahedronGeometry(0.06, 2), [6.3, base + 0.08, 2.64]);
  kit.cylinder(m.paper, { radius: 0.06, height: 0.03 }, [6.48, base + 0.045, 2.42]);
  kit.box(m.stone, [0.5, 0.004, 0.035], [6.4, base + 0.032, 2.56], [0, 0.4, 0]);
  kit.box(ctx.olive, [0.03, 0.022, 0.02], [6.3, base + 0.045, 2.53], [0, 0.4, 0]);

  // Lop Nur: a desert airfield, the runway and a few aprons.
  kit.box(m.sand, [0.5, 0.03, 0.5], [6.4, base + 0.015, 4.5]);
  kit.box(m.stone, [0.44, 0.004, 0.05], [6.4, base + 0.032, 4.48], [0, -0.35, 0]);
  kit.box(m.stone, [0.1, 0.004, 0.025], [6.34, base + 0.032, 4.6], [0, 0.6, 0]);
  [[6.25, 4.33], [6.32, 4.33], [6.55, 4.65]].forEach(([x, z]) => kit.box(m.paper, [0.05, 0.025, 0.04], [x, base + 0.045, z]));

  // Mannahatta: one block, land cover and streets, the river edge.
  kit.box(ctx.olive, [0.5, 0.03, 0.5], [6.4, base + 0.015, 6.5]);
  kit.box(ctx.water, [0.12, 0.031, 0.5], [6.21, base + 0.016, 6.5]);
  const random = createRandom(1609);
  for (let ix = 0; ix < 4; ix += 1) {
    for (let iz = 0; iz < 5; iz += 1) {
      if (random() < 0.25) continue;
      const height = 0.02 + random() * 0.09;
      kit.box(random() < 0.5 ? m.paper : m.card, [0.05, height, 0.06], [6.33 + ix * 0.07, base + 0.03 + height / 2, 6.32 + iz * 0.085]);
    }
  }

  // The projection wall: the one real frame of Pine Gap the portfolio holds.
  const worlds = channelById(ctx, "worlds").artifact;
  const screenWidth = 4.2;
  const screenHeight = screenWidth * (worlds.height / worlds.width);
  kit.box(m.ebony, [0.04, screenHeight + 0.12, screenWidth + 0.12], [9.98, 2.02, 4.5]);
  const projection = new Mesh(
    new PlaneGeometry(screenWidth, screenHeight),
    // A projected picture, not a lamp: shown at its own brightness on every tier.
    new MeshBasicMaterial({ map: ctx.loadImage(worlds.src), toneMapped: false, color: new Color(0.8, 0.8, 0.8) })
  );
  // Bias light: a cool strip behind the screen, spilling onto the wall.
  const cool = [0.72, 0.86, 1];
  addWash(ctx, { center: [10, 2.02 + screenHeight / 2 + 0.36, 4.5], facing: FACE.east, size: [screenWidth + 0.5, 0.8], color: cool, strength: 0.3, up: true });
  addWash(ctx, { center: [10, 2.02 - screenHeight / 2 - 0.36, 4.5], facing: FACE.east, size: [screenWidth + 0.5, 0.8], color: cool, strength: 0.22 });
  projection.position.set(9.955, 2.02, 4.5);
  projection.rotation.y = FACE.east;
  ctx.scene.add(projection);
  addPlacard(ctx, {
    size: [1.3, 0.3],
    position: [9.975, 0.62, 4.5],
    rotation: [0, FACE.east, 0],
    width: 900,
    content: { eyebrow: "Still frame, not a live feed", title: "Pine Gap: After Hours", lines: [worlds.caption], ground: "#0c0f0e", ink: "#f2fbf7", accent: "#e7b85e" },
  });
  // The projector and the faint cone of its throw.
  kit.box(m.plastic, [0.3, 0.12, 0.34], [5.2, 3.55, 4.5]);
  kit.cylinder(m.steel, { radius: 0.012, height: 0.3, segments: 8 }, [5.2, 3.8, 4.5]);
  kit.cylinder(m.glass, { radius: 0.04, height: 0.02, segments: 20 }, [5.36, 3.55, 4.5], [0, 0, Math.PI / 2]);
  const beamGeometry = new BufferGeometry();
  const lens = [5.37, 3.55, 4.5];
  const corners = [
    [9.95, 2.02 + screenHeight / 2, 4.5 - screenWidth / 2],
    [9.95, 2.02 + screenHeight / 2, 4.5 + screenWidth / 2],
    [9.95, 2.02 - screenHeight / 2, 4.5 + screenWidth / 2],
    [9.95, 2.02 - screenHeight / 2, 4.5 - screenWidth / 2],
  ];
  const beam = [];
  const fade = [];
  for (let index = 0; index < 4; index += 1) {
    const a = corners[index];
    const b = corners[(index + 1) % 4];
    beam.push(...lens, ...a, ...b);
    fade.push(1, 0, 0);
  }
  beamGeometry.setAttribute("position", new Float32BufferAttribute(beam, 3));
  beamGeometry.setAttribute("aFade", new Float32BufferAttribute(fade, 1));
  const beamMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: `attribute float aFade; varying float vFade; void main(){ vFade = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vFade; void main(){ gl_FragColor = vec4(0.75, 0.85, 0.82, 0.008 + 0.03 * vFade * vFade); }`,
  });
  const beamMesh = new Mesh(beamGeometry, beamMaterial);
  beamMesh.renderOrder = 4;
  beamMesh.frustumCulled = false;
  ctx.scene.add(beamMesh);

  // The control desk: two controllers on one input path.
  kit.box(m.walnut, [2.4, 0.05, 0.8], [6.4, 0.725, 8.6]);
  kit.box(m.steel, [2.3, 0.7, 0.04], [6.4, 0.35, 8.98]);
  [5.25, 7.55].forEach((x) => kit.box(m.steel, [0.04, 0.7, 0.76], [x, 0.35, 8.6]));
  kit.box(m.plastic, [0.16, 0.05, 0.1], [6.4, 0.775, 8.78]);
  const controllers = [5.98, 6.82].map((x, index) => {
    const group = new Group();
    group.position.set(x, 0.762, 8.5);
    group.add(part(new BoxGeometry(0.17, 0.035, 0.09), m.plastic));
    [-0.06, 0.06].forEach((dx) => group.add(part(new CylinderGeometry(0.03, 0.03, 0.04, 16), m.plastic, [dx, 0, 0.03])));
    group.add(part(new CylinderGeometry(0.012, 0.012, 0.02, 12), m.rubber, [-0.035, 0.026, -0.01]));
    group.add(part(new BoxGeometry(0.012, 0.004, 0.012), index ? m.amber : m.mint, [0.04, 0.02, -0.012], { shadow: false }));
    ctx.scene.add(group);
    kit.tube(m.rubber, [[x, 0.765, 8.55], [x, 0.752, 8.66], [(x + 6.4) / 2, 0.752, 8.74], [6.4, 0.77, 8.76]], { radius: 0.004 });
    return group;
  });
  [["person", 5.98], ["agent", 6.82]].forEach(([word, x]) =>
    addLabel(ctx, {
      size: [0.14, 0.04],
      position: [x, 0.751, 8.38],
      // Read from the north side of the desk, where the visitor stands.
      rotation: [-Math.PI / 2, Math.PI, 0],
      width: 256,
      draw: (context, { width, height, fonts }) => {
        context.fillStyle = "#e9efe9";
        context.fillRect(0, 0, width, height);
        context.fillStyle = "#050806";
        context.font = `600 ${Math.round(height * 0.55)}px ${fonts.mono}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(word.toUpperCase(), width / 2, height / 2);
      },
    })
  );
  dyn.controllers = { groups: controllers, lift: 0, target: 0 };

  // Three monitors over the desk: the dioramas' ground, drawn as plans. They
  // were made for the room, like the dioramas, and say so.
  const plans = [
    { x: 5.55, turn: -0.32, title: "Elevation contours", kind: "contours" },
    { x: 6.4, turn: 0, title: "Site plan, three worlds", kind: "plan" },
    { x: 7.25, turn: 0.32, title: "Street grid", kind: "grid" },
  ];
  plans.forEach((plan) => {
    const monitor = kit.at([plan.x, 0.75, 8.86], plan.turn);
    monitor.box(m.plastic, [0.62, 0.38, 0.03], [0, 0.4, 0], null, { bevel: 0.008 });
    monitor.box(m.aluminium, [0.05, 0.22, 0.03], [0, 0.13, 0.03]);
    monitor.box(m.aluminium, [0.22, 0.012, 0.16], [0, 0.006, 0.04], null, { bevel: 0.004 });
    addLabel(ctx, {
      size: [0.59, 0.35],
      position: monitor.place([0, 0.4, -0.017]),
      rotation: [0, Math.PI + plan.turn, 0],
      width: 512,
      glow: true,
      source: 0.12,
      draw: (context, { width, height, fonts }) => {
        context.fillStyle = "#060a09";
        context.fillRect(0, 0, width, height);
        const random = createRandom(plan.x * 100);
        context.lineWidth = 1.2;
        if (plan.kind === "contours") {
          for (let ring = 1; ring < 13; ring += 1) {
            context.strokeStyle = ring % 4 ? "rgba(137,242,194,0.45)" : "rgba(231,184,94,0.8)";
            context.beginPath();
            for (let step = 0; step <= 64; step += 1) {
              const a = (step / 64) * Math.PI * 2;
              const r = ring * 13 * (1 + 0.18 * Math.sin(a * 3 + ring * 0.4) + 0.08 * Math.sin(a * 5));
              const px = width * 0.45 + Math.cos(a) * r * 1.3;
              const py = height * 0.55 + Math.sin(a) * r * 0.8;
              if (step) context.lineTo(px, py);
              else context.moveTo(px, py);
            }
            context.stroke();
          }
        } else if (plan.kind === "grid") {
          context.strokeStyle = "rgba(137,242,194,0.5)";
          for (let x = 30; x < width; x += 34) {
            context.beginPath();
            context.moveTo(x, 50);
            context.lineTo(x + 20, height - 20);
            context.stroke();
          }
          for (let y = 60; y < height; y += 22) {
            context.beginPath();
            context.moveTo(20, y);
            context.lineTo(width - 20, y - 8);
            context.stroke();
          }
          context.fillStyle = "rgba(231,184,94,0.55)";
          for (let index = 0; index < 18; index += 1) context.fillRect(40 + random() * (width - 90), 70 + random() * (height - 110), 18, 12);
        } else {
          context.strokeStyle = "rgba(137,242,194,0.6)";
          [0.25, 0.5, 0.75].forEach((u, index) => {
            context.strokeRect(width * u - 60, height * 0.55 - 60, 120, 120);
            context.fillStyle = index === 0 ? "rgba(231,184,94,0.7)" : "rgba(137,242,194,0.35)";
            context.beginPath();
            context.arc(width * u, height * 0.55, 16 + index * 6, 0, Math.PI * 2);
            context.fill();
          });
        }
        context.fillStyle = "#f2fbf7";
        context.font = `600 20px ${fonts.mono}`;
        context.fillText(plan.title.toUpperCase(), 22, 34);
        context.fillStyle = "#e7b85e";
        context.font = `500 15px ${fonts.mono}`;
        context.fillText("DRAWN FOR THE ROOM · NOT A LIVE FEED", 22, height - 16);
      },
    });
  });
}

/* ------------------------------------------------------------------ gallery */

function buildGallery(ctx, dyn) {
  dyn.sculptures = buildSculptures(ctx);
  const { kit, m } = ctx;
  const art = channelById(ctx, "art").artifact;
  const hangings = [
    { object: "art-0", panel: 0, position: [6.75, 1.82, -8.968], facing: FACE.north, height: 1.5 },
    { object: "art-1", panel: 1, position: [9.968, 1.74, -6.3], facing: FACE.east, height: 1.06 },
    { object: "art-2", panel: 2, position: [9.968, 1.74, -3], facing: FACE.east, height: 1.06 },
  ];
  dyn.paintings = hangings.map((hanging) => {
    const panel = art.panels[hanging.panel];
    const width = hanging.height * (panel.width / panel.height);
    const framed = addFramedImage(ctx, {
      src: panel.src,
      size: [width, hanging.height],
      position: hanging.position,
      facing: hanging.facing,
      frame: hanging.panel === 0 ? m.ebony : m.oak,
      mat: hanging.panel !== 0,
      impasto: hanging.panel === 0,
      lift: 0.085,
    });
    // A small caption beside each, in the gallery's own words.
    const side = width / 2 + (hanging.panel !== 0 ? 0.32 : 0.26);
    const cos = Math.cos(hanging.facing);
    const sin = Math.sin(hanging.facing);
    addPlacard(ctx, {
      size: [0.26, 0.17],
      position: [
        hanging.position[0] + cos * side + sin * 0.004,
        1.32,
        hanging.position[2] - sin * side + cos * 0.004,
      ],
      rotation: [0, hanging.facing, 0],
      width: 320,
      content: { eyebrow: "Christopher Woodyard", title: panel.caption, lines: [] },
    });
    // The head hangs from the track, and its black barrel and lens point
    // along the same axis as its beam. Slightly off-axis light reads the paint.
    const forward = new Vector3(sin, 0, cos);
    const source = new Vector3(...hanging.position).addScaledVector(forward, 1.7).setY(3.62);
    source.x += cos * 0.24; source.z -= sin * 0.24;
    const target = new Vector3(...hanging.position);
    target.y -= 0.10;
    const aim = target.clone().sub(source).normalize();
    const spot = new SpotLight(0xfff2df, hanging.panel === 0 ? 17 : 14, 5, 0.57, 0.91, 2);
    spot.position.copy(source); spot.target.position.copy(target);
    // All three are fixed, range-limited and unshadowed, including on Light.
    ctx.scene.add(spot, spot.target);
    kit.cylinder(m.iron, { radius: 0.018, height: 0.17, segments: 12 }, [source.x,3.72,source.z]);
    const head = kit.at(source.toArray(), Math.atan2(aim.x, aim.z));
    const pitch = -Math.asin(aim.y);
    const barrel = new CylinderGeometry(0.048, 0.041, 0.152, 24).rotateX(Math.PI / 2);
    head.add(m.iron, barrel, [0,0,0], [pitch,0,0]);
    const lens = new CylinderGeometry(0.036,0.036,0.002,24).rotateX(Math.PI / 2);
    head.add(m.diffuser, lens, [0, -Math.sin(pitch)*0.077, Math.cos(pitch)*0.077], [pitch,0,0]);
    return { ...hanging, framed, spot };
  });
  kit.box(m.iron, [0.04, 0.03, 8.6], [8.25, 3.82, -4.5]);
  kit.box(m.iron, [3.2, 0.03, 0.04], [6.75, 3.82, -7.25]);

  // A bench to sit and look from.
  addGalleryBench(ctx, [6.8, -4.6], 0, { length: 1.5, depth: 0.48 });

  // The exhibition card by the door.
  const exhibitions = workById(ctx, "exhibitions");
  addPlacard(ctx, {
    size: [0.8, 0.6],
    position: [5.2, 1.5, -0.142],
    rotation: [0, FACE.south, 0],
    width: 640,
    content: {
      eyebrow: "Exhibited",
      title: exhibitions.title,
      lines: [exhibitions.body, ...exhibitions.evidence.map((entry) => "→ " + entry.label)],
    },
  });

  // Cymatics, by the painting of its own still.
  const cymatics = workById(ctx, "cymatics");
  addPlacard(ctx, {
    size: [0.46, 0.4],
    position: [9.97, 1.4, -1.9],
    rotation: [0, FACE.east, 0],
    width: 480,
    content: { eyebrow: statusLine(cymatics), title: cymatics.title, lines: [cymatics.question, cymatics.body] },
  });

  // Signal Lab: a console you play by scrolling, kept as a scroll.
  const signalLab = workById(ctx, "signal-lab");
  kit.box(m.paper, [0.6, 0.98, 0.6], [4.6, 0.49, -7.6]);
  kit.cylinder(m.paper, { radius: 0.05, height: 0.42, segments: 20 }, [4.6, 1.04, -7.68], [0, 0.3, Math.PI / 2]);
  addLabel(ctx, {
    size: [0.4, 0.2],
    position: [4.6, 0.987, -7.48],
    rotation: [-Math.PI / 2 + 0.05, 0.3, 0],
    width: 480,
    draw: (context, { width, height, fonts }) => {
      context.fillStyle = "#efe9dc";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#2e6b55";
      context.lineWidth = 3;
      context.beginPath();
      for (let x = 0; x <= width - 40; x += 3) {
        const y = height * 0.55 + Math.sin(x * 0.06) * Math.sin(x * 0.011) * height * 0.28;
        if (x === 0) context.moveTo(20 + x, y);
        else context.lineTo(20 + x, y);
      }
      context.stroke();
      context.fillStyle = "#1a201d";
      context.font = `700 26px ${fonts.display}`;
      context.fillText(signalLab.title, 20, 36);
    },
  });
  addPlacard(ctx, {
    size: [0.36, 0.2],
    position: [4.6, 0.62, -7.296],
    rotation: [0, 0, 0],
    width: 400,
    content: { eyebrow: statusLine(signalLab), title: signalLab.body, lines: [] },
  });
}

/* ---------------------------------------------------------- recording room */

function buildRecordingStudio(ctx, dyn) {
  const { kit, m } = ctx;
  addRug(ctx, [0, 7.4], [2.8, 2.4], "kazak-music");

  // Felt on the south wall, behind the player.
  addSlatWall(ctx, {
    center: [0, 1.85, 8.999],
    facing: FACE.south,
    width: 6.7,
    height: 3.5,
    washes: [
      { at: 1, direction: -1, reach: 0.34 },
      { at: 0, direction: 1, reach: 0.18, strength: 0.7 },
    ],
  });
  [[-2.55, m.fabricRust], [-1.65, m.fabricCharcoal], [1.65, m.fabricCharcoal], [2.55, m.fabricOlive]].forEach(([x, fabric]) => {
    addAcousticPanel(ctx, { center: [x, 1.78, 8.97], facing: FACE.south, size: [0.74, 1.24], fabric });
  });
  // A diffuser over the rack, its wells cut to a quadratic-residue sequence.
  addDiffuser(ctx, { center: [3.379, 2.42, 6.3], facing: FACE.east, columns: 9, rows: 7, cell: 0.1 });

  // The record shelf over the credenza. One sleeve has a name on it; the rest
  // are blank spines.
  const records = addShelf(ctx, { center: [-3.38, 1.52, 6.4], facing: FACE.west, width: 1.9, depth: 0.3, wash: 0.62 });
  const spines = createRandom(45);
  let along = -0.86;
  while (along < 0.3) {
    const thick = 0.006 + spines() * 0.006;
    const at = records(along, 0.017 + 0.155);
    kit.box(ctx.books[Math.floor(spines() * ctx.books.length)], [thick, 0.31, 0.29], [at[0], at[1], at[2]], [0, Math.PI / 2, (spines() - 0.5) * 0.04]);
    along += thick + 0.003;
  }
  addTrailingPlant(ctx, records(0.7), { seed: 64, strands: 11 });

  // The synthesizer on its stand. Keys face the player, who stands south.
  const synth = { x: 0, z: 7.22, y: 0.96 };
  const stand = kit.at([synth.x, 0, synth.z]);
  for (const side of [-1, 1]) {
    for (const depth of [-0.11, 0.11]) {
      stand.tube(m.iron, [[side * 0.265, 0.03, depth], [-side * 0.207, 0.884, depth]], { radius: 0.013, segments: 2, radial: 10 });
    }
    for (const [x,y,length] of [[side*0.265,0.022,0.39], [side*0.207,0.885,0.32]]) {
      stand.cylinder(m.iron, { radius: 0.017, height: length, segments: 14 }, [x,y,0], [Math.PI / 2,0,0]);
      for (const end of [-1,1]) stand.cylinder(m.rubber, { radius: 0.021, height: 0.065, segments: 14 }, [x,y,end*(length/2-0.028)], [Math.PI/2,0,0]);
    }
  }
  stand.cylinder(m.aluminium, { radius: 0.021, height: 0.255, segments: 18 }, [0,0.51,0], [Math.PI / 2,0,0]);
  kit.box(m.iron, [0.492, 0.056, 0.332], [synth.x,synth.y-0.028,synth.z]);
  for (const dx of [-0.254,0.254]) kit.box(m.walnut, [0.018,0.091,0.341], [dx,synth.y-0.014,synth.z], null, { bevel: 0.006 });
  const { keys, whiteCount } = createKeyboard(ctx.practice.channels);
  const keyWidth = 0.0235;
  const keyFront = synth.z + 0.159;
  const keyMeshes = new Map();
  const whiteGeometry = new RoundedBoxGeometry(keyWidth - 0.0008, 0.019, 0.15, 1, 0.0014);
  const blackGeometry = new RoundedBoxGeometry(keyWidth * 0.55, 0.025, 0.09, 1, 0.0017);
  whiteGeometry.translate(0, 0, 0.075);
  blackGeometry.translate(0, 0, 0.045);
  keys.forEach((key) => {
    // White keys sit on whole slots; a black key's slot is half a key back,
    // so the same formula centres it on the line between two white keys.
    const x = synth.x + 0.03 + (key.slot + 0.5 - whiteCount / 2) * keyWidth;
    const pivot = new Group();
    pivot.position.set(x, synth.y + (key.black ? 0.026 : 0.011), keyFront - (key.black ? 0.16 : 0.15));
    const material = key.black ? m.ebony : key.channel ? ctx.keyChannel : m.ivory;
    const mesh = new Mesh(key.black ? blackGeometry : whiteGeometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    ctx.scene.add(pivot);
    keyMeshes.set(key.midi, { pivot, key, press: 0, target: 0 });
  });
  dyn.keys = keyMeshes;
  // A tilted, silk-screened panel. Each scale is centred on the shaft of the
  // parameter it controls; the screen and the moving knobs share its slope.
  const panel = new Group();
  panel.position.set(0, synth.y + 0.025, synth.z - 0.076);
  panel.rotation.x = 0.28;
  ctx.scene.add(panel);
  panel.add(part(new BoxGeometry(0.492, 0.012, 0.163), m.iron, [0,-0.006,0]));
  const names = ["shape", "attack", "release", "brightness"];
  const knobsX = [-0.158, -0.095, -0.032, 0.031];
  addLabel(ctx, {
    size: [0.482,0.151], position: [0,0.0005,0], rotation: [-Math.PI/2,0,0], parent: panel, width: 1024,
    draw(c, { width, height, fonts }) {
      c.fillStyle = "#292b29"; c.fillRect(0,0,width,height);
      c.fillStyle = "#dcd2b1"; c.font = `600 37px ${fonts.display}`;
      c.fillText("VANTA",26,53);
      c.fillStyle = "#b8b6a6"; c.font = `19px ${fonts.mono}`; c.fillText("FIVE NOTES",173,51);
      c.fillStyle = "#a89973"; c.fillRect(24,68,width-48,2);
      const knobY = height * (0.5 + 0.009/0.151);
      names.forEach((name,i) => {
        const x = width * (0.5 + knobsX[i]/0.482);
        for (let tick = 0; tick <= 10; tick++) {
          const angle = (0.75 + 1.5 * tick / 10) * Math.PI;
          c.strokeStyle = "#c2beac"; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x+Math.cos(angle)*38,knobY+Math.sin(angle)*38);
          c.lineTo(x+Math.cos(angle)*45,knobY+Math.sin(angle)*45); c.stroke();
        }
        c.font = `18px ${fonts.mono}`; c.textAlign = "center";
        c.fillStyle = "#e0d7c2"; c.fillText(name.toUpperCase(),x,knobY+73);
      });
    },
  });
  dyn.synthKnobs = names.map((name,i) => {
    const group = new Group();
    group.position.set(knobsX[i], 0.0115, 0.009);
    group.add(part(new CylinderGeometry(0.012,0.016,0.020,24), m.rubber));
    group.add(part(new CylinderGeometry(0.011,0.011,0.002,24), m.aluminium, [0,0.011,0]));
    group.add(part(new BoxGeometry(0.0017,0.001,0.009), m.ivory, [0,0.0125,-0.006]));
    panel.add(group);
    return { name, group };
  });
  const synthDisplay = createScreen(320, 150);
  panel.add(part(new BoxGeometry(0.129,0.003,0.069), m.rubber, [0.153,0.002,0.01]));
  const displayMesh = new Mesh(new PlaneGeometry(0.12,0.056),
    asSource(ctx, new MeshBasicMaterial({ map: synthDisplay.texture, toneMapped: false }), 0.15));
  displayMesh.position.set(0.153,0.004,0.01);
  displayMesh.rotation.x = -Math.PI/2;
  panel.add(displayMesh);
  dyn.synthDisplay = { screen: synthDisplay, mesh: displayMesh };

  // Monitor speakers, cones that move with the level.
  dyn.cones = [-1.35, 1.35].map((x) => {
    kit.cylinder(m.steel, { radius: 0.12, height: 0.03 }, [x, 0.015, 6.7]);
    kit.cylinder(m.steel, { radius: 0.02, height: 0.95 }, [x, 0.49, 6.7]);
    kit.box(m.steel, [0.18, 0.02, 0.18], [x, 0.965, 6.7]);
    kit.box(m.walnut, [0.22, 0.34, 0.25], [x, 1.14, 6.7], [0, x < 0 ? 0.3 : -0.3, 0], { bevel: 0.018 });
    const facing = x < 0 ? 0.3 : -0.3;
    kit.box(m.plastic, [0.2, 0.32, 0.006], [x + Math.sin(facing) * 0.123, 1.14, 6.7 + Math.cos(facing) * 0.123], [0, facing, 0], { bevel: 0.002 });
    const speaker = kit.at([x, 1.09, 6.7], facing);
    const front = 0.133;
    // The paper cone moves along the voice coil. Its surround and mounting
    // screws stay seated in the front baffle.
    speaker.torus(m.rubber, { radius: 0.067, tube: 0.007, segments: 48, tubeSegments: 8 }, [0,0,front]);
    speaker.torus(m.iron, { radius: 0.078, tube: 0.003, segments: 48, tubeSegments: 6 }, [0,0,front]);
    const driver = new Group();
    driver.position.set(...speaker.place([0,0,front]));
    driver.rotation.y = facing;
    const cone = new Mesh(lathe([[0,0.006],[0.009,0.007],[0.019,0.003],[0.024,0.001],
      [0.041,0.003],[0.060,0.007],[0.064,0.009]].reverse(), 48).rotateX(Math.PI / 2), m.feltDark);
    driver.add(cone); ctx.scene.add(driver);
    speaker.torus(m.iron, { radius: 0.031, tube: 0.003, segments: 32, tubeSegments: 6 }, [0,0.153,front]);
    speaker.sphere(m.aluminium, { radius: 1, segments: 22, scale: [0.021,0.021,0.009] }, [0,0.153,front]);
    for (let i=0; i<4; i++) {
      const a = (i+0.5)*Math.PI/2;
      speaker.cylinder(m.steel, { radius: 0.003, height: 0.002, segments: 8 }, [0.076*Math.cos(a),0.076*Math.sin(a),front+0.002], [Math.PI/2,0,0]);
    }
    return cone;
  });

  // The credenza and turntable, with Green Machine waiting by it.
  kit.box(m.iron, [0.48, 0.055, 1.87], [-3.09, 0.0275, 6.4]);
  kit.box(m.walnut, [0.58, 0.615, 2.0], [-3.09, 0.3625, 6.4]);
  kit.box(m.tableWalnut, [0.59, 0.027, 2.015], [-3.09, 0.6865, 6.4]);
  for (const z of [5.75, 6.4, 7.05]) {
    kit.box(m.walnut, [0.016, 0.571, 0.644], [-2.795, 0.357, z]);
    kit.box(m.brassDull, [0.017, 0.009, 0.092], [-2.781, 0.586, z + 0.21], null, { bevel: 0.003 });
  }
  const music = channelById(ctx, "music");
  const cover = ctx.art.panels.find((panel) => /green-machine/.test(panel.src));
  dyn.record = addRecordPlayer(ctx, music.artifact, cover);
  addPlacard(ctx, {
    size: [0.3, 0.16],
    position: [-2.985, 0.701, 6.87],
    rotation: [-Math.PI / 2, FACE.west, 0],
    width: 380,
    content: { eyebrow: "Indigo People", title: music.artifact.title, lines: [`${music.artifact.duration}-second excerpt`] },
  });

  // The rack: a scope that reads the synth, two meters, and a patch bay with
  // one cable hanging loose.
  kit.box(m.ebony, [0.56, 1.5, 0.56], [3.1, 0.75, 6.3]);
  kit.box(m.aluminium, [0.012, 1.42, 0.5], [2.817, 0.78, 6.3]);
  const rackScope = createScreen(384, 200);
  const rackMesh = new Mesh(
    new PlaneGeometry(0.34, 0.177),
    asSource(ctx, new MeshBasicMaterial({ map: rackScope.texture, toneMapped: false }))
  );
  rackMesh.position.set(2.81, 1.3, 6.3);
  rackMesh.rotation.y = FACE.east;
  coverGlass(rackMesh, ctx.m.screenGlass);
  ctx.scene.add(rackMesh);
  dyn.rackScope = { screen: rackScope, mesh: rackMesh };
  dyn.vu = [6.18, 6.42].map((z) => {
    kit.box(m.paper, [0.004, 0.1, 0.16], [2.811, 1.05, z]);
    const needle = part(new BoxGeometry(0.003, 0.08, 0.004), m.ebony, [0, 0.04, 0], { shadow: false });
    const pivot = new Group();
    pivot.position.set(2.806, 1.0, z);
    pivot.add(needle);
    ctx.scene.add(pivot);
    return pivot;
  });
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      kit.cylinder(m.brass, { radius: 0.007, height: 0.012, segments: 10 }, [2.808, 0.82 - row * 0.07, 6.08 + column * 0.063], [0, 0, Math.PI / 2]);
    }
  }
  const loose = new Group();
  const plugged = new Group();
  const cableMaterial = ctx.cable;
  const tube = (points) => {
    const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
    const mesh = new Mesh(new TubeGeometry(curve, 40, 0.006, 6, false), cableMaterial);
    mesh.castShadow = true;
    return mesh;
  };
  loose.add(tube([[2.8, 0.82, 6.08], [2.7, 0.7, 6.1], [2.62, 0.4, 6.2], [2.66, 0.18, 6.38], [2.72, 0.12, 6.5]]));
  plugged.add(tube([[2.8, 0.82, 6.08], [2.68, 0.66, 6.25], [2.7, 0.62, 6.5], [2.8, 0.75, 6.52]]));
  plugged.visible = false;
  ctx.scene.add(loose, plugged);
  dyn.patch = { loose, plugged };

  // A sofa facing the synthesizer, for listening back, with a side table.
  addSofa(ctx, [0, 4.89], Math.PI, { fabric: m.fabricRust, length: 2.2, depth: 0.9 });
  addSideTable(ctx, [1.41, 4.85], { height: 0.5, radius: 0.2, top: m.walnut });
  kit.box(m.vinyl, [0.31, 0.012, 0.31], [1.41, 0.507, 4.85], [0, 0.4, 0], { bevel: 0 });
  kit.box(m.card, [0.32, 0.006, 0.32], [1.4, 0.516, 4.86], [0, 0.25, 0], { bevel: 0 });

  // A warm lamp in the far corner, so the room is somewhere to stay.
  kit.cylinder(m.iron, { radius: 0.14, height: 0.02 }, [2.95, 0.01, 8.45]);
  kit.cylinder(m.brass, { radius: 0.01, height: 1.55, segments: 8 }, [2.95, 0.78, 8.45]);
  kit.cylinder(ctx.shade, { radius: 0.16, radiusTop: 0.12, height: 0.26, segments: 28, open: true }, [2.95, 1.62, 8.45]);
  kit.sphere(m.bulb, { radius: 0.045, segments: 14 }, [2.95, 1.6, 8.45]);
  // The light sits a little inside the shade, toward the room: this close
  // to pale plaster a bare point would burn a hot spot into the corner.
  dyn.studioLamp = accentLight(ctx, new PointLight(0xffc48a, 1.5, 6, 2));
  dyn.studioLamp.position.set(2.72, 1.5, 8.2);
  addGlow(ctx, [2.95, 1.6, 8.45], { color: 0xffc98a, size: 0.7, opacity: 0.35 });

  // A microphone on a boom stand in the corner, in its shock mount, with a
  // pop filter on a gooseneck.
  kit.cylinder(m.iron, { radius: 0.14, height: 0.02 }, [-2.3, 0.01, 8.3]);
  kit.cylinder(m.steel, { radius: 0.01, height: 1.5, segments: 8 }, [-2.3, 0.76, 8.3]);
  kit.cylinder(m.steel, { radius: 0.007, height: 0.5, segments: 8 }, [-2.18, 1.52, 8.18], [0.9, 0.8, 0]);
  kit.torus(m.steel, { radius: 0.045, tube: 0.004, segments: 24, tubeSegments: 6 }, [-2.02, 1.64, 8.03], [0, 0.8, 0]);
  kit.cylinder(m.aluminium, { radius: 0.026, height: 0.15, segments: 20 }, [-2.02, 1.66, 8.03]);
  kit.sphere(m.steel, { radius: 0.03, segments: 16 }, [-2.02, 1.755, 8.03]);
  kit.tube(m.steel, [[-2.12, 1.6, 8.12], [-2.02, 1.62, 7.96], [-1.95, 1.72, 7.92]], { radius: 0.003, segments: 10, radial: 5 });
  kit.torus(m.ebony, { radius: 0.07, tube: 0.005, segments: 32, tubeSegments: 6 }, [-1.94, 1.73, 7.9], [0, 0.8, 0]);
  kit.cylinder(m.glassClear, { radius: 0.068, height: 0.002, segments: 32 }, [-1.94, 1.73, 7.9], [Math.PI / 2, 0.8, 0]);

  // Headphones laid on the credenza, and an audio interface on the rack.
  kit.torus(m.plastic, { radius: 0.09, tube: 0.008, segments: 28, tubeSegments: 8, arc: Math.PI }, [-3.12, 0.72, 7.02], [-Math.PI / 2, 0.3, 0]);
  [-1, 1].forEach((side) => {
    kit.cylinder(m.plastic, { radius: 0.045, height: 0.04, segments: 24 }, [-3.12 + side * 0.087 * Math.cos(0.3), 0.722, 7.02 - side * 0.087 * Math.sin(0.3)]);
    kit.cylinder(m.leather, { radius: 0.04, height: 0.012, segments: 24 }, [-3.12 + side * 0.087 * Math.cos(0.3), 0.748, 7.02 - side * 0.087 * Math.sin(0.3)]);
  });
  kit.box(m.plastic, [0.18, 0.055, 0.3], [3.08, 1.5 + 0.0275, 6.3], null, { bevel: 0.008 });
  kit.box(m.aluminium, [0.004, 0.045, 0.29], [2.988, 1.5 + 0.0275, 6.3]);
  [6.2, 6.26, 6.32, 6.38].forEach((z, index) =>
    kit.cylinder(index < 2 ? m.brass : m.aluminium, { radius: 0.011, height: 0.012, segments: 14 }, [2.984, 1.53, z], [0, 0, Math.PI / 2])
  );
  addLabel(ctx, {
    size: [0.05, 0.016],
    position: [2.985, 1.53, 6.44],
    rotation: [0, FACE.east, 0],
    width: 96,
    glow: true,
    source: 0.15,
    draw: (context, { width, height }) => {
      context.fillStyle = "#050806";
      context.fillRect(0, 0, width, height);
      ["#89f2c2", "#89f2c2", "#89f2c2", "#e7b85e", "#b0503c"].forEach((color, index) => {
        context.fillStyle = color;
        context.fillRect(6 + index * 18, 5, 12, height - 10);
      });
    },
  });
}

/* -------------------------------------------------------------------- build */

export const buildRooms = (ctx) => {
  const dyn = {};
  const extra = (color, options = {}) => new MeshStandardMaterial({ color, roughness: 0.8, ...options });
  ctx.books = [0x5a2620, 0x23382f, 0x1e2a3a, 0x8a6a2e, 0x3b3f3c, 0xc9bfa6, 0x101211, 0x4b3a5a, 0x6f4a2a].map((color) =>
    extra(color, { roughness: 0.78 })
  );
  ctx.stem = extra(0x4a3a26, { roughness: 0.9 });
  // A lit lampshade: paper with the lamp's light coming through it.
  ctx.shade = extra(0xe6dcc6, { roughness: 0.9, side: DoubleSide, emissive: new Color(1, 0.72, 0.42), emissiveIntensity: 1.1 });
  ctx.hood = extra(0x0b0c0c, { roughness: 0.92, side: DoubleSide });

  ctx.pcb = extra(0x0f3b2a, { roughness: 0.5 });
  ctx.ochre = extra(0x8a3f22, { roughness: 1 });
  ctx.olive = extra(0x41513a, { roughness: 1 });
  ctx.water = extra(0x22404e, { roughness: 0.3 });
  ctx.cable = extra(0xe7b85e, { roughness: 0.5 });
  ctx.keyChannel = extra(0xd8f2e4, { roughness: 0.35 });
  // Cased green glass, lit from inside.
  ctx.bankerGlass = extra(0x1d5a3c, { roughness: 0.12, side: DoubleSide, emissive: new Color(0x58c48a), emissiveIntensity: 0.45 });
  ctx.art = channelById(ctx, "art").artifact;

  ctx.bindings = createBindings(ctx.tier.anisotropy);
  buildHall(ctx, dyn);
  buildArchiveInstallation(ctx, dyn);
  buildLibrary(ctx, dyn);
  buildWorkbench(ctx, dyn);
  buildSimulationRoom(ctx, dyn);
  buildGallery(ctx, dyn);
  buildRecordingStudio(ctx, dyn);
  return dyn;
};
