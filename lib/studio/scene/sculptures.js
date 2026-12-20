// Moving parts stay separate from the fixed joinery. Each group shares a
// pivot with its real support. Nothing rotates until a visitor turns it.
import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import gallery from "../gallery";
import { addPlacard } from "./props";

const { sin, cos, PI } = Math;
const tau = 2 * PI;

function part(parent, geometry, material) {
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function surface(cols, rows, sample) {
  const xyz = [], uv = [], faces = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const [x, y, z, u, v] = sample(i / cols, j / rows);
      const a = xyz.length / 3, b = a + cols + 1;
      xyz.push(x, y, z);
      uv.push(u, v);
      if (j < rows && i < cols) faces.push(a, a+1, b, b, a+1, b+1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

// Cross sections follow the outline in the impasto painting. Sample the
// front orthographically and wrap the colour around the solid back.
function portrait(root, paint) {
  const profile = [[0,.32],[.05,.26],[.13,.096],[.19,.083],[.24,.116],
    [.33,.18],[.46,.201],[.6,.226],[.69,.259],[.87,.25],[.95,.19],[1,.043]];
  const bands = [[], [], [], [], []];
  for (let k = 0; k < 36; k++) {
    const t = (k + .5) / 36;
    const index = profile.findIndex(([y]) => y > t);
    const [low, a] = profile[index-1], [high, b] = profile[index];
    const width = a + (b - a) * (t - low) / (high - low);
    const band = t < .49 ? 0 : t < .665 ? 1 + k % 3 : 4;
    const section = surface(48, 5, (u, v) => {
      const angle = tau * u;
      const r = [0, .97, 1, 1, .97, 0][Math.round(v*5)];
      const x = r * width * sin(angle);
      const z = r * (.66 * Math.min(.24, width) * cos(angle) +
        .057 * Math.exp(-((t-.48)**2) * 105) * Math.max(0,cos(angle))**24);
      const y = t + .026 * (v - .5);
      return [x, (y-.5)*.84, z, .5+x/.675, y];
    });
    bands[band].push(section);
  }
  const stacks = bands.map(layers => part(root, mergeGeometries(layers), paint));
  return amount => {
    stacks.forEach((mesh, i) => {
      mesh.position.x = [0, -.16, .25, .11, 0][i] * amount;
      mesh.rotation.y = (i-2) * amount * .19;
    });
  };
}

function leafFan(root, paint) {
  const blades = Array.from({ length: 9 }, (_, i) => {
    const g = surface(8, 22, (u, v) => {
      const w = sin(PI * v) ** .75;
      const x = (u - .5) * .2 * w;
      return [x + .058*sin(v*5), .72*v, w*(.072 - Math.abs(x)*.62),
        .5 + x * 3.9 + .08 * sin(i*3), v];
    });
    const blade = part(root, g, paint);
    blade.position.y = -.42;
    return blade;
  });
  return amount => blades.forEach((blade, i) => {
    const s = (i - 4) / 4;
    blade.rotation.set(.36 * sin(i * 2.4), s * .75, s * (.18 + .73 * amount), "ZXY");
  });
}

function bloom(root, metal, copper) {
  const rings = [];
  for (let i = 0; i < 7; i++) {
    const r = .079 + i*.05;
    const pieces = [new TorusGeometry(r, .005, 7, 80)];
    for (let j = 0; j < 24; j++) {
      const a = tau*j/24;
      pieces.push(new SphereGeometry(.012, 6, 5).translate(r*cos(a),r*sin(a),0));
      if (i) pieces.push(new BoxGeometry(.048,.004,.004).translate(r-.025,0,0).rotateZ(a));
    }
    rings.push(part(root, mergeGeometries(pieces), i%2 ? metal : copper));
  }
  part(root, new SphereGeometry(.055, 22, 16), metal);
  return amount => rings.forEach((mesh, i) => {
    mesh.rotation.y = amount * (6-i) * PI/7;
    mesh.rotation.x = amount * sin(i*2.2) * .44;
  });
}

// The cabinet is a set of small mechanical interpretations of the scores.
// The original experiments supply the sounds, images and calculations.
function model(form, group, metal, copper) {
  const sides = [[], []];
  const wire = (side, sample, radius = .008, segments = 52) => {
    const points = Array.from({ length: segments+1 }, (_, i) => new Vector3(...sample(i/segments)));
    sides[side].push(new TubeGeometry(new CatmullRomCurve3(points), segments, radius, 6));
  };
  const hoop = (side, r, y, pitch) => sides[side].push(
    new TorusGeometry(r, .008, 6, 52).rotateX(pitch).translate(0,y,0));
  if (form === "matrix") {
    for (let i = 0; i < 27; i++) {
      const x = i%3-1, y = Math.floor(i/3)%3-1, z = Math.floor(i/9)-1;
      sides[i%2].push(new BoxGeometry(.107,.107,.107).translate(.183*x,.183*y,.183*z));
    }
  } else if (form === "seals") {
    for (let i = 0; i < 72; i++) {
      const a = tau*i/72;
      sides[i%2].push(new BoxGeometry(.019,.032,.075+.065*(i%9)/9)
        .translate(0,.313,0).rotateZ(a));
    }
    hoop(0,.23,0,0);
    hoop(1,.26,0,0);
  } else if (form === "echo" || form === "return" || form === "held") {
    for (let i = 0; i < 12; i++) {
      const r = form === "echo" ? .31-.035*(i%6) : .28-.13*cos(i*.55);
      hoop(i%2, r, (i-5.5)*.047, form === "return" ? .18*i : PI/2);
    }
  } else if (form === "viii" || form === "x") {
    // The cut through the portrait and five bowed strings.
    const n = { viii: 17, x: 5 }[form];
    for (let i = 0; i < n; i++) {
      const s = (i/(n-1)-.5)*2;
      if (form === "viii") sides[i%2].push(new BoxGeometry(.63-.32*s*s,.023,.17)
        .rotateY(s*.75).translate(.08*sin(i),s*.29,0));
      if (form === "x") wire(i%2, t => [.228*s,.64*(t-.5),.17*sin(t*PI)*cos(s*3)], .013);
    }
    if (form === "x") hoop(0,.33,0,0);
  } else {
    const count = { string: 3, spectrum: 14, modes: 7, traces: 3 }[form] || 5;
    for (let i = 0; i < count; i++) {
      wire(i%2, t => {
        const s = i/(count-1) - .5, a = t*tau;
        if (form === "string") return [.24*s*sin(a*.5),.69*(t-.5),.1*sin(a)*s];
        if (form === "spectrum") return [.52*s,.29*cos(a),(.12+.07*sin(i*3))*sin(a)];
        if (form === "traces") return [.62*(t-.5),.31*s+.092*sin(a*(i+1)),.16*cos(a*2)];
        return [.31*cos(a),.26*sin(a),.142*sin(a*(i+1))];
      }, .009);
    }
    if (form === "string") hoop(0,.346,0,0);
  }
  const halves = sides.map((pieces, i) => part(group, mergeGeometries(pieces), i ? copper : metal));
  return amount => {
    halves[0].rotation.y = -.86*amount;
    halves[1].rotation.y = 1.42*amount;
    halves[1].position.y = .079*amount;
  };
}

// Two concertina-folded sheets hinged at the middle of After You. The
// image is sampled continuously across all eight faces when laid flat.
function foldedPrint(group, paper, metal) {
  part(group, new CylinderGeometry(.007, .007, .69, 12), metal);
  for (const y of [-.345, .345]) part(group, new SphereGeometry(.017, 14, 9), metal).position.y = y;
  const pages = [-1, 1].map(side => {
    const panels = [];
    for (let i = 0; i < 4; i++) {
      panels.push(surface(1, 1, (u,v) => {
        const t = i + (side === 1 ? u : 1-u);
        return [side*.083*t, .655*(v-.5), (i%2 ? 1-t+i : t-i)*.046, .5+side*t/8, v];
      }));
    }
    const sheet = part(group, mergeGeometries(panels), paper);
    sheet.rotation.z = side * -.08;
    return sheet;
  });
  return amount => pages.forEach((page, index) => {
    const side = index === 0 ? -1 : 1;
    page.rotation.y = side * (amount - .15) * 1.24;
    page.rotation.z = side * (.08 + amount*.28);
  });
}

function experimentCase(root, metal, copper, paper) {
  const works = gallery.cabinet.map(({form}) => {
    const group = new Group();
    group.name = "Study " + form;
    root.add(group);
    return { group, form, change: form === "ix" ? foldedPrint(group, paper, metal) : model(form, group, metal, copper) };
  });
  return (amount, selected) => {
    for (const work of works) {
      work.group.visible = work.form === selected;
      if (work.group.visible) work.change(amount);
    }
  };
}

export function buildSculptures(ctx) {
  const { kit, m, scene } = ctx;
  const paintings = ctx.practice.channels.find(c => c.id === "art").artifact.panels;
  const copper = new MeshStandardMaterial({ color: 0xd0764a, metalness: .64, roughness: .29 });
  const metal = new MeshStandardMaterial({ color: 0xeac082, metalness: .54, roughness: .28 });
  const enamel = map => new MeshStandardMaterial({
    map, roughness: .44, metalness: .06, side: DoubleSide,
    emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .18,
  });
  const works = new Map();
  for (const { id, title, at: [x,z], stand, panel } of gallery.plinths) {
    const yaw = Math.atan2(stand[0]-x, stand[1]-z);
    const base = kit.at([x,0,z], yaw);
    base.cylinder(m.iron, { radius: .296, height: .065, segments: 36 }, [0,.033,0]);
    base.cylinder(m.stoneware, { radius: .287, radiusTop: .244, height: .77, segments: 48 }, [0,.45,0]);
    base.cylinder(m.brassDull, { radius: .277, height: .022, segments: 48 }, [0,.846,0]);
    base.cylinder(m.walnut, { radius: .284, height: .037, segments: 48 }, [0,.875,0]);
    const mast = panel == null ? .117 : panel === 2 ? .425 : .04;
    base.cylinder(m.brass, { radius: .012, height: mast, segments: 12 }, [0,.893+mast/2,0]);
    for (const height of [.113,.143,.805]) {
      base.torus(m.brassDull, { radius: .288-(height-.065)*.056, tube: .003,
        segments: 48, tubeSegments: 4 }, [0,height,0], [PI/2,0,0]);
    }
    base.box(m.iron, [.332,.131,.034], [0,.709,.258]);
    addPlacard(ctx, {
      position: [x+.277*sin(yaw),.709,z+.277*cos(yaw)], size: [.32,.12],
      rotation: [0,yaw,0], width: 480,
      content: { eyebrow: "Sculpture", title, lines: [], ground: "#26241f", ink: "#fffbe1", accent: "#edbd79" },
    });
    const root = new Group();
    root.name = id;
    root.position.set(x,1.327,z);
    scene.add(root);
    if (panel == null) {
      // The two halves of each new score sit inside one brass gimbal.
      part(root, new TorusGeometry(.43, .009, 8, 80), metal);
      part(root, new CylinderGeometry(.006, .006, .84, 8), metal).position.z = -.018;
    }
    const paint = () => enamel(ctx.loadImage(paintings[panel].src));
    const move = panel === 0 ? portrait(root, paint()) : panel === 1 ? leafFan(root, paint()) :
      panel === 2 ? bloom(root, metal, copper) :
      experimentCase(root, metal, copper, enamel(ctx.loadImage("/materials/studio/folded-cards.webp")));
    const adjust = ({ turn, amount, form }) => {
      root.rotation.y = yaw + turn * PI / 180;
      move(amount, form);
    };
    works.set(id, adjust);
    adjust({ turn: 0, amount: .32, form: "ix" });
  }
  return (id, state) => works.get(id)?.(state);
}
