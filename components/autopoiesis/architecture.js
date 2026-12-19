// A forced-perspective installation. From the mark on the floor the ten
// separate pieces of paper and the five lamps occupy one picture plane.
// The paper is genuinely folded in depth, even when the camera is at zero.
import * as T from "three";
import geometry from "../../lib/autopoiesis/folds";

import stagePlan from "../../lib/autopoiesis/space";

const { shapes, centres } = geometry;
const { listener, pins, boards } = stagePlan;
const W = 3.62, D = 3.82, floor = -2.08;
const stops = [2.03, 1.42, 2.57, 1.73, 1.26, 2.31, 1.61, 2.74, 2.12, 1.54];

function texture(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  return map;
}

function cube(w, h, d, material, x, y, z) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

function point(x, y, d) {
  return new T.Vector3((x / 1000 - 0.5) * W * d / D, (0.5 - y / 1000) * W * d / D, -d);
}

function slip(index, map) {
  const polygon = shapes[index];
  const d = stops[index];
  const vertices = polygon.map(([x, y], j) => point(x, y, d + [0.053, -0.078, 0.041, -0.11, 0.083, -0.046][j]));
  const centre = point(...centres[index], d);
  const positions = [], uv = [];
  const faces = T.ShapeUtils.triangulateShape(polygon.map(([x, y]) => new T.Vector2(x, y)), []);
  for (const face of faces) {
    for (const k of face) {
      positions.push(...vertices[k].clone().sub(centre).toArray());
      uv.push(polygon[k][0] / 1000, 1 - polygon[k][1] / 1000);
    }
  }
  const surface = new T.BufferGeometry();
  surface.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  surface.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  surface.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    map, roughness: 0.84, side: T.DoubleSide, flatShading: true,
    emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.28,
  });
  const mesh = new T.Mesh(surface, material);
  mesh.position.copy(centre);
  mesh.userData = { index };
  const rim = new T.BufferGeometry().setFromPoints(vertices.map((v) => v.clone().sub(centre)));
  mesh.add(new T.LineLoop(rim, new T.LineBasicMaterial({ color: 0xffe4ae, transparent: true, opacity: 0.7 })));
  return mesh;
}

// Reflect the five lamps on brushed stone. The samples use their real
// texture, with a roughened reflection that fades with distance.
function stone(map) {
  const surface = new T.ShaderMaterial({
    uniforms: { plate: { value: map } },
    vertexShader: "varying vec3 p; void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: [
      "uniform sampler2D plate; varying vec3 p;",
      "float grain(vec2 x){return fract(sin(dot(x,vec2(13.62,123.071)))*28765.17);}",
      "void main(){",
      "vec3 d=normalize(p-cameraPosition); d.y=-d.y;",
      "vec3 q=p+d*((-3.82-p.z)/d.z); vec2 uv=q.xy/3.62+.5;",
      "float dust=grain(floor(p.xz*vec2(428.,929.)));",
      "float stone=grain(floor(p.xz*vec2(7.,130.)));",
      "uv+=vec2((dust-.5)*.045,(stone-.5)*.052);",
      "vec2 edge=min(uv,1.-uv);",
      "float glow=smoothstep(-.04,.09,min(edge.x,edge.y));",
      "float slots=.48+.52*smoothstep(.0,.16,abs(fract(uv.x*5.+.5)-.5));",
      "vec3 lit=texture2D(plate,clamp(uv,0.,1.),5.2).rgb;",
      "vec3 c=vec3(.008,.009,.010)+(.003*dust+.002*stone);",
      "c+=lit*slots*glow*.32*exp(-.7*(p.z+3.82));",
      "c+=vec3(.038,.011,.004)*exp(-.84*abs(p.z+3.9));",
      "float seam=smoothstep(0.,.0025,min(fract(p.x/1.24+.5),fract(p.z/1.2+.17)));",
      "gl_FragColor=vec4(c*(.53+.47*seam),1.);",
      "#include <colorspace_fragment>",
      "}",
    ].join("\n"),
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(22, 14), surface);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, floor, -1.7);
  return mesh;
}

function lamps(scene, map) {
  const frame = new T.MeshStandardMaterial({ color: 0x241e1c, roughness: 0.46, metalness: 0.58 });
  const strip = new T.MeshBasicMaterial({ color: 0xffd49c });
  const bars = [];
  for (let i = 0; i < 5; i++) {
    const w = W / 5;
    const x = (i - 2) * w;
    scene.add(cube(w - 0.008, W + 0.03, 0.109, frame, x, 0, -D - 0.065));
    const lamp = new T.PlaneGeometry(w - 0.018, W);
    const uv = lamp.getAttribute("uv");
    for (let j = 0; j < uv.count; j++) uv.setX(j, (i + uv.getX(j)) / 5);
    const panel = new T.Mesh(lamp, new T.MeshBasicMaterial({ map, color: 0xded7c6 }));
    panel.position.set(x, 0, -D);
    scene.add(panel);
    const slit = cube(w - 0.035, 0.006, 0.015, strip, x, -W / 2 - 0.04, -D + 0.005);
    scene.add(slit);
    bars.push(panel);
  }
  return bars;
}

// The folded tips hang in front of the lamps. Fine copper threads join
// them to their sounding points. A strike puts tension on its own thread.
function threads(scene, pieces) {
  return pieces.map((piece, index) => {
    const [x, d] = pins[index];
    const origin = point(...shapes[index][0], stops[index] + 0.053);
    const pos = new T.Vector3(x, floor + 0.01, -d);
    const thread = new T.BufferGeometry().setFromPoints([origin, pos]);
    const material = new T.LineBasicMaterial({ color: 0xffdd9c, transparent: true, opacity: 0.32 });
    const wire = new T.Line(thread, material);
    const foot = new T.Mesh(new T.CylinderGeometry(0.027, 0.046, 0.072, 14),
      new T.MeshStandardMaterial({ color: 0xb9925d, roughness: 0.34, metalness: 0.62 }));
    foot.position.copy(pos);
    scene.add(wire, foot);
    const tip = origin.clone().sub(piece.position);
    return (level) => {
      wire.visible = piece.visible;
      const p = tip.clone().applyEuler(piece.rotation).add(piece.position);
      thread.attributes.position.setXYZ(0, p.x, p.y, p.z);
      thread.attributes.position.needsUpdate = true;
      material.opacity = 0.35 + 0.62 * level;
    };
  });
}

function soundingBoard(scene, side) {
  const panel = new T.Group();
  const wood = new T.MeshStandardMaterial({ color: 0x251f1c, roughness: 0.74 });
  const lip = new T.MeshBasicMaterial({ color: 0xdcad73 });
  const edge = new T.MeshStandardMaterial({ color: 0x090c0c, roughness: 0.71 });
  panel.add(cube(0.07, 4.65, 5.2, wood, 0, 0.22, -1.8));
  panel.add(cube(0.01, 0.008, 4.1, lip, -side * 0.052, -1.93, -1.77));
  for (let i = 0; i < 7; i++) {
    panel.add(cube(0.104, 4.65, 0.024, edge, 0, 0.22, -3.46 + i * 0.59));
  }
  scene.add(panel);
  return panel;
}

function surround(scene) {
  const velvet = new T.MeshStandardMaterial({ color: 0x181715, roughness: 1 });
  const metal = new T.MeshStandardMaterial({ color: 0x171c1a, roughness: 0.7, metalness: 0.42 });
  const brass = new T.MeshBasicMaterial({ color: 0xe4a059 });
  scene.add(cube(16, 8, 0.13, velvet, 0, 0.45, -4.09));
  scene.add(cube(14, 0.18, 8.5, metal, 0, 2.49, -0.5));
  for (const sign of [-1, 1]) {
    const source = new T.PointLight(sign < 0 ? 0xff5426 : 0x325aff, 10.6, 5.9, 1.6);
    source.position.set(sign * 2.39, -0.37, -3.32);
    scene.add(source);
    for (let i = 0; i < 10; i++) {
      const rail = cube(0.047, 5.4, 0.178, metal, sign * (1.918 + i * 0.135), 0, -3.94);
      rail.rotation.y = sign * 0.32;
      scene.add(rail);
    }
    scene.add(cube(0.012, 4.15, 0.015, brass, sign * 3.21, 0.05, -3.74));
    scene.add(cube(2.7, 0.009, 0.016, brass, sign * 3.14, -2.038, -3.76));
  }
  const ambient = new T.HemisphereLight(0xfff2df, 0xa8b1b7, 1.38);
  const high = new T.DirectionalLight(0xfff0ce, 1.94);
  high.position.set(-1.5, 4, 2.17);
  scene.add(ambient, high);
}

export function buildRoom(canvas, resolution = 0) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  const scene = new T.Scene();
  scene.background = new T.Color(0x100c0b);
  const camera = new T.PerspectiveCamera(59, 1, 0.08, 25);
  const back = texture(resolution || 1280), cuts = texture(resolution || 1024);
  const boxes = lamps(scene, back);
  const pieces = shapes.map((_, i) => slip(i, cuts));
  scene.add(...pieces, stone(back));
  surround(scene);
  const wires = threads(scene, pieces);
  const sides = [-1, 1].map((sign) => soundingBoard(scene, sign));

  let shown = null, version = -1;
  const current = (sheet) => shown === sheet && version === sheet.version;

  function size(w, h, ratio = 1) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = 360 * Math.atan(0.687 / Math.min(1, camera.aspect * 1.15)) / Math.PI;
    camera.updateProjectionMatrix();
  }

  function repaint({ stage, sheet }) {
    const n = cuts.image.width;
    const g = cuts.image.getContext("2d");
    g.drawImage(stage, 0, 0, n, n);
    cuts.needsUpdate = true;
    if (shown !== sheet) {
      const wall = back.image.getContext("2d");
      const width = back.image.width;
      wall.drawImage(stage, 0, 0, width, width);
      wall.save();
      wall.scale(width / 1000, width / 1000);
      wall.fillStyle = "#e8dcc0";
      wall.strokeStyle = "#7b5d40";
      wall.lineWidth = 0.95;
      for (const path of shapes) {
        wall.beginPath();
        path.forEach(([x, y], j) => j ? wall.lineTo(x, y) : wall.moveTo(x, y));
        wall.closePath();
        wall.fill();
        wall.stroke();
      }
      wall.restore();
      back.needsUpdate = true;
      shown = sheet;
    }
    for (const mesh of pieces) mesh.visible = !!sheet.notes[mesh.userData.index];
    boards(sheet.notes).forEach((x, i) => { sides[i].position.x = x; });
    version = sheet.version;
  }

  function expose(state, swing, { zoom = 1, x = 0, y = 0 } = {}) {
    const { position, mark, sheet } = state;
    camera.position.set(listener(position), 0, 0);
    camera.lookAt(x, y, -3.26);
    if (zoom !== camera.zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    if (!current(sheet)) repaint(state);
    for (const mesh of pieces) {
      const { index: i } = mesh.userData;
      const tilt = mark?.source === i ? swing * mark.weight : 0;
      mesh.rotation.set(-0.37 * tilt, 0.53 * tilt * (i % 2 ? 1 : -1), 0.04 * tilt);
      mesh.material.emissiveIntensity = 0.24 + 0.27 * tilt;
      wires[i](tilt);
    }
    for (let i = 0; i < boxes.length; i++) {
      const glimpse = mark && (mark.index === i || mark.index === 9 - i) ? swing : 0;
      boxes[i].material.color.setRGB(0.77 + glimpse * 0.21, 0.72 + glimpse * 0.14, 0.64 + glimpse * 0.11);
    }
    renderer.render(scene, camera);
  }

  function pick(x, y) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new T.Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height);
    const ray = new T.Raycaster();
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(pieces.filter((piece) => piece.visible), false)[0];
    if (hit) return hit.object.userData.index;
    const lamp = ray.intersectObjects(boxes, false)[0];
    if (!lamp) return -1;
    return geometry.foldAt(1000 * lamp.uv.x, 1000 * (1 - lamp.uv.y));
  }

  function dispose() {
    scene.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
    });
    back.dispose();
    cuts.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return { size, current, expose, pick, dispose };
}

// A visitor sees the same scene as the fixed-frame camera. Only this live
// projection trades resolution for timing when the graphics driver is slow.
export function enter(canvas, initial, onLoss) {
  const room = buildRoom(canvas);
  const active = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state = initial, last = null, start = 0, animation = 0;
  let previous = NaN, disposed = false;
  let pixels = 1240000, latency = 0, drewAt = 0;

  function resize() {
    if (disposed) return;
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    room.size(w, h, Math.min(1.45, devicePixelRatio || 1, Math.sqrt(pixels / (w * h))));
    render();
  }

  function render() {
    cancelAnimationFrame(animation);
    if (disposed || document.hidden) return;
    const { mark } = state;
    const dt = (performance.now() - start) / 1000;
    const swing = mark && !active.matches && dt < 0.54 ? Math.sin(Math.PI * dt / 0.54) ** 2 : 0;
    drewAt = performance.now();
    room.expose(state, swing);
    if (mark && dt < 0.54 && !active.matches) animation = requestAnimationFrame(animate);
  }

  // Preserve scheduling headroom when a browser is drawing in software.
  function animate(t) {
    if (document.hidden || disposed) return;
    const elapsed = t - drewAt;
    if (elapsed < 31) {
      animation = requestAnimationFrame(animate);
      return;
    }
    latency = 0.78 * latency + 0.22 * elapsed;
    if (latency > 70 && pixels > 510000) {
      pixels = Math.round(pixels * 0.63);
      latency = 0;
      resize();
    } else render();
  }

  function update(next) {
    state = next;
    if (last === state.mark && room.current(state.sheet) && previous === state.position) return;
    if (last !== state.mark) {
      start = performance.now();
      last = state.mark;
    }
    previous = state.position;
    render();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", render);
  canvas.addEventListener("webglcontextlost", onLoss);
  resize();
  return {
    update, pick: room.pick,
    dispose() {
      disposed = true;
      cancelAnimationFrame(animation);
      observer.disconnect();
      document.removeEventListener("visibilitychange", render);
      canvas.removeEventListener("webglcontextlost", onLoss);
      room.dispose();
    },
  };
}
