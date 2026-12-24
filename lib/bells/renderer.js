// Draws the bells with WebGPU, and nothing else: no library, no baked light.
// The programs are in shaders.js; this file owns the memory they share and
// the order they run in.
//
//   once      turn the five outlines into distances and normals
//   a frame   gather   a few more rays for some of the light patches
//             settle   mix the seven lights by how bright each is now
//             draw     follow a ray, and what it reflects, for every pixel
//             hold     average with the frames before, moved to where they are now
//             glare    light scattered in the eye
//             show     exposure, the shoulder, and out to the screen

import plateModes from "../plate/modes";
import optics from "./optics";
import profiles from "./profiles";
import programs from "./shaders";
import view from "./view";

const { DOMAIN, WALL, insideRows, outsideRows } = profiles;
const { BASES, BELLS, COLS, FACE, PATCHES, ROWS, SIDE, createPrograms } = programs;

const FLOAT = "rgba16float";
const VEC4 = 16;
const HEADER = 21 + BELLS;
const BELL_VECS = 17;
const PLEAT_ROWS = 256;
const GLARE_LEVELS = 6;
const LAMP_KELVIN = 5000;
const BULB = 0.017;
// How bright glass burns when nothing is struck: a lit window seen across a
// dark room, on a screen where white is one.
const GLOW = 0.25;

// Metres from the rail the cords are tied to. The bells hang at the height of
// your face, close enough to a limewashed wall to lay their colours on it.
const ROOM = { half: 3.6, floor: -1.95, ceiling: 0.95, back: -0.6, front: 4.2, plate: 1.3 };

// A screen that can go brighter than white. The browser says whether it kept
// to it: one that cannot falls back to standard without a word.
const configure = (context, device, wantBright) => {
  const preferred = navigator.gpu.getPreferredCanvasFormat();
  if (wantBright) {
    try {
      context.configure({ device, format: FLOAT, alphaMode: "premultiplied", toneMapping: { mode: "extended" } });
      if (context.getConfiguration?.()?.toneMapping?.mode === "extended") return { format: FLOAT, bright: true };
    } catch {
      // Not on this browser.
    }
  }
  context.configure({ device, format: preferred, alphaMode: "premultiplied" });
  return { format: preferred, bright: false };
};

export async function createBellRenderer({ canvas = null, bells, enamels, harmonics, fine = true, bright = false, allowSoftware = false }) {
  if (!navigator.gpu) throw new Error("This browser has no WebGPU.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("There is no graphics adapter.");
  if (!allowSoftware && (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter)) {
    throw new Error("The only graphics adapter is a software one.");
  }
  const device = await adapter.requestDevice();
  const owned = [];
  const own = (thing) => { owned.push(thing); return thing; };
  let failed = null;
  let onLost = null;
  let closed = false;
  device.addEventListener("uncapturederror", ({ error }) => {
    failed ??= error;
    console.warn("The bells' renderer reported an error.", error.message);
  });
  device.lost.then((info) => { if (!closed) onLost?.(info); });

  const context = canvas?.getContext("webgpu") ?? null;
  if (canvas && !context) throw new Error("The canvas would not open for WebGPU.");
  const screen = context ? configure(context, device, bright) : { format: "rgba8unorm", bright: false };

  const upload = (data, usage) => {
    const buffer = own(device.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST }));
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  };
  const { COMPUTE, FRAGMENT, VERTEX } = GPUShaderStage;
  const group = (entries) => device.createBindGroupLayout({ entries: entries.map((entry, binding) => ({ binding, ...entry })) });
  const readBuffer = (visibility) => ({ visibility, buffer: { type: "read-only-storage" } });
  const writeBuffer = { visibility: COMPUTE, buffer: { type: "storage" } };
  const picture = { visibility: FRAGMENT, texture: { sampleType: "float" } };
  const store = { visibility: COMPUTE, storageTexture: { access: "write-only", format: FLOAT, viewDimension: "2d-array" } };
  const bind = (layout, resources) => device.createBindGroup({
    layout, entries: resources.map((resource, binding) => ({ binding, resource })),
  });

  const layouts = {
    build: group([{ visibility: COMPUTE, buffer: {} }, readBuffer(COMPUTE), readBuffer(COMPUTE), readBuffer(COMPUTE), store, store]),
    common: group([
      { visibility: COMPUTE | FRAGMENT | VERTEX, buffer: {} },
      readBuffer(COMPUTE | FRAGMENT),
      { visibility: COMPUTE | FRAGMENT, texture: { sampleType: "float", viewDimension: "2d-array" } },
      { visibility: COMPUTE | FRAGMENT, texture: { sampleType: "float", viewDimension: "2d-array" } },
      { visibility: COMPUTE | FRAGMENT, sampler: {} },
    ]),
    light: group([writeBuffer, { visibility: COMPUTE, buffer: { hasDynamicOffset: true, minBindingSize: 16 } }, writeBuffer]),
    draw: group([readBuffer(FRAGMENT), readBuffer(FRAGMENT)]),
    hold: group([picture, picture, picture]),
    pair: group([picture, picture]),
    shrink: group([picture, { visibility: FRAGMENT, sampler: {} }]),
    spread: group([picture, { visibility: FRAGMENT, sampler: {} }, picture]),
  };

  const source = createPrograms(DOMAIN);
  const compile = async (name) => {
    const module = device.createShaderModule({ code: source[name], label: `bells ${name}` });
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter(({ type }) => type === "error");
    if (errors.length) {
      const lines = source[name].split("\n");
      throw new Error(errors.map((e) => `bells ${name}:${e.lineNum} ${e.message}\n  ${lines[e.lineNum - 1] ?? ""}`).join("\n"));
    }
    return module;
  };
  const compute = async (name, groups) => device.createComputePipelineAsync({
    label: `bells ${name}`,
    layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
    compute: { module: await compile(name), entryPoint: "main" },
  });
  const render = async (name, groups, targets) => {
    const module = await compile(name);
    return device.createRenderPipelineAsync({
      label: `bells ${name}`,
      layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
      vertex: { module, entryPoint: "cover" },
      fragment: { module, entryPoint: "main", targets: targets.map((format) => ({ format })) },
    });
  };
  const formats = [...new Set([screen.format, "rgba8unorm"])];
  const [build, gather, settle, draw, hold, shrink, spread, ...shows] = await Promise.all([
    compute("build", [layouts.build]),
    compute("gather", [layouts.common, layouts.light]),
    compute("settle", [layouts.common, layouts.light]),
    render("draw", [layouts.common, layouts.draw], [FLOAT, FLOAT]),
    render("hold", [layouts.common, layouts.hold], [FLOAT]),
    render("shrink", [layouts.shrink], [FLOAT]),
    render("spread", [layouts.spread], [FLOAT]),
    ...formats.map((format) => render("show", [layouts.common, layouts.pair], [format])),
  ]);
  const show = Object.fromEntries(formats.map((format, i) => [format, shows[i]]));

  // The turned outlines ---------------------------------------------------

  const cell = fine ? 0.0006 : 0.0009;
  const across = Math.ceil(DOMAIN.radius / cell);
  const down = Math.ceil((DOMAIN.top - DOMAIN.bottom) / cell);
  const layers = (count) => own(device.createTexture({
    size: [across, down, count], format: FLOAT, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  }));
  const shape = layers(BELLS);
  const skin = layers(BELLS * 2);
  const smooth = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
  const array = { dimension: "2d-array" };

  {
    const points = [];
    const loops = [];
    const ranges = bells.map((bell) => {
      const from = loops.length;
      const add = (outline, tag, fluted) => {
        loops.push([points.length, outline.length, tag, fluted ? 1 : 0]);
        outline.forEach(({ r, y, nr, ny }) => points.push([r, y, nr, ny]));
      };
      add(bell.glass.points, 2, false);
      bell.metal.forEach(({ points: outline, material, fluted }) => add(outline, material, fluted));
      return [from, loops.length - from];
    });
    const tall = DOMAIN.top - DOMAIN.bottom;
    const pleats = new Float32Array(BELLS * PLEAT_ROWS * 4);
    bells.forEach((bell, b) => {
      for (let i = 0; i < PLEAT_ROWS; i += 1) {
        const y = DOMAIN.top - ((i + 0.5) / PLEAT_ROWS) * tall;
        pleats.set([bell.pleatAt(y), bell.fluteAt(y)], (b * PLEAT_ROWS + i) * 4);
      }
    });
    const temporary = [
      upload(new Float32Array(points.flat()), GPUBufferUsage.STORAGE),
      upload(new Uint32Array(loops.flat()), GPUBufferUsage.STORAGE),
      upload(pleats, GPUBufferUsage.STORAGE),
    ];
    const encoder = device.createCommandEncoder();
    ranges.forEach(([from, count], b) => {
      const header = new ArrayBuffer(32);
      new Float32Array(header, 0, 4).set([DOMAIN.radius, DOMAIN.top, tall, PLEAT_ROWS]);
      new Uint32Array(header, 16, 4).set([b, from, count, b * PLEAT_ROWS]);
      const uniform = upload(new Uint8Array(header), GPUBufferUsage.UNIFORM);
      const pass = encoder.beginComputePass();
      pass.setPipeline(build);
      pass.setBindGroup(0, bind(layouts.build, [{ buffer: uniform }, ...temporary.map((buffer) => ({ buffer })), shape.createView(array), skin.createView(array)]));
      pass.dispatchWorkgroups(Math.ceil(across / 8), Math.ceil(down / 8));
      pass.end();
    });
    device.queue.submit([encoder.finish()]);
  }

  // Light -----------------------------------------------------------------

  const outline = new Float32Array(BELLS * 2 * ROWS * 4);
  bells.forEach((bell, b) => [outsideRows(bell, ROWS), insideRows(bell, ROWS)].forEach((rows, side) => {
    rows.forEach(({ r, y, nr, ny }, row) => outline.set([r, y, nr, ny], ((b * 2 + side) * ROWS + row) * 4));
  }));
  const outlineBuffer = upload(outline, GPUBufferUsage.STORAGE);
  const learned = own(device.createBuffer({ size: PATCHES * BASES * VEC4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
  const lit = own(device.createBuffer({ size: PATCHES * VEC4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
  const table = plateModes.createModeTable(harmonics, 256);
  const figure = upload(Float32Array.from({ length: BELLS * 256 }, (_, i) => table[i * 2]), GPUBufferUsage.STORAGE);

  const lampColour = optics.blackBody(LAMP_KELVIN);
  const glasses = bells.map(({ id }) => optics.createGlass(enamels[id].lamp, WALL, lampColour));
  // One unit of a lamp is whatever makes its glass burn at GLOW.
  const lamps = bells.map((bell, b) => {
    const reach = bell.widest * 0.95;
    const { trim } = glasses[b];
    const radiance = (GLOW * trim * Math.PI) / optics.irradianceFromBall(1, BULB, reach, 1);
    return lampColour.map((channel) => channel * radiance);
  });
  const glows = bells.map((_, b) => lampColour.map((channel, i) =>
    (GLOW * glasses[b].trim * channel * glasses[b].transmit[i]) / (1 - glasses[b].lining)));

  const frame = new Float32Array((HEADER + BELLS * BELL_VECS) * 4);
  const frameBuffer = own(device.createBuffer({ size: frame.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const common = bind(layouts.common, [{ buffer: frameBuffer }, { buffer: outlineBuffer }, shape.createView(array), skin.createView(array), smooth]);
  const PASSES = 32;
  const STRIDE = Math.max(256, device.limits.minUniformBufferOffsetAlignment);
  const passBuffer = own(device.createBuffer({ size: STRIDE * PASSES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const lightGroup = bind(layouts.light, [{ buffer: learned }, { buffer: passBuffer, size: 16 }, { buffer: lit }]);
  const drawGroup = bind(layouts.draw, [{ buffer: lit }, { buffer: figure }]);

  // Pictures --------------------------------------------------------------

  let size = [0, 0];
  let pictures = null;
  let fresh = true;
  let still = 0;
  let count = 0;
  let learnedSteps = 0;
  let last = null;

  const resize = (width, height) => {
    const limit = device.limits.maxTextureDimension2D;
    const next = [Math.min(limit, Math.max(8, Math.round(width))), Math.min(limit, Math.max(8, Math.round(height)))];
    if (next[0] === size[0] && next[1] === size[1]) return;
    size = next;
    if (canvas) [canvas.width, canvas.height] = size;
    pictures?.all.forEach((texture) => texture.destroy());
    const make = (w, h) => device.createTexture({
      size: [Math.max(1, w), Math.max(1, h)], format: FLOAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const now = make(...size);
    const moved = make(...size);
    const held = [make(...size), make(...size)];
    const small = Array.from({ length: GLARE_LEVELS }, (_, i) => make(size[0] >> (i + 1), size[1] >> (i + 1)));
    const wide = small.slice(0, -1).map(({ width: w, height: h }) => make(w, h));
    const views = (textures) => textures.map((texture) => texture.createView());
    const [nowView, movedView] = views([now, moved]);
    const [heldViews, smallViews, wideViews] = [held, small, wide].map(views);
    pictures = {
      all: [now, moved, ...held, ...small, ...wide],
      nowView, movedView, heldViews, smallViews, wideViews,
      hold: [0, 1].map((i) => bind(layouts.hold, [nowView, movedView, heldViews[1 - i]])),
      shrink: [0, 1].map((i) => smallViews.map((_, level) => bind(layouts.shrink, [level ? smallViews[level - 1] : heldViews[i], smooth]))),
      spread: wideViews.map((_, level) => bind(layouts.spread, [level === wideViews.length - 1 ? smallViews[level + 1] : wideViews[level + 1], smooth, smallViews[level]])),
      show: [0, 1].map((i) => bind(layouts.pair, [heldViews[i], wideViews[0]])),
    };
    fresh = true;
  };

  const vec = (at, values) => frame.set(values, at * 4);

  // `poses` hold each bell's axes, crown, hinge and tongue; see session.js.
  const describe = (scene, moving) => {
    const past = last ?? scene;
    const { eye, corner, right, down: fall } = scene.view;
    const away = corner.map((value, i) => value - eye[i]);
    const face = [right[1] * fall[2] - right[2] * fall[1], right[2] * fall[0] - right[0] * fall[2], right[0] * fall[1] - right[1] * fall[0]];
    const distance = Math.abs(away.reduce((sum, value, i) => sum + value * face[i], 0)) / Math.hypot(...face);
    vec(0, eye); vec(1, corner); vec(2, right); vec(3, fall);
    vec(4, past.view.eye);
    view.toScreen(past.view).forEach((row, i) => vec(5 + i, row));
    vec(8, [size[0], size[1], 1 / size[0], 1 / size[1]]);
    // Halton's sequence scatters the samples inside each pixel.
    const halton = (i, base) => { let f = 1; let r = 0; for (let k = i; k > 0; k = Math.floor(k / base)) { f /= base; r += f * (k % base); } return r; };
    const step = (count % 32) + 1;
    vec(9, [halton(step, 2) - 0.5, halton(step, 3) - 0.5, count % 65536, scene.time ?? 0]);
    vec(10, [scene.exposure ?? 1, screen.bright && !scene.plain ? 4 : 1, scene.room ?? 0, scene.haze ?? 0.0007]);
    const history = fresh ? 0 : moving ? 0.9 : still;
    vec(11, [scene.furnace ? 1 : 0, 0, 0, history]);
    vec(12, [ROOM.half, ROOM.floor, ROOM.ceiling, ROOM.back]);
    vec(13, [ROOM.front, ROOM.plate, scene.turn ?? 0, Math.hypot(...fall) / size[1] / distance]);
    // Five lamps, the sky, and what burns in the room. A light can change its
    // colour for nothing too: red never becomes blue however often it bounces.
    const [sky, tint, hearth] = [scene.sky ?? 1, scene.dusk ?? [1, 1, 1], scene.hearth ?? 1];
    [...scene.lamps.map((level) => [level, level, level]), tint.map((share) => share * sky), [hearth, hearth, hearth]]
      .forEach((light, k) => vec(14 + k, [...light, 0]));
    bells.forEach((bell, b) => {
      vec(21 + b, [scene.sand?.[b] ?? 0, bell.harmonic, 0, 0]);
      const at = HEADER + b * BELL_VECS;
      const write = (pose, offset, hang) => {
        pose.axes.forEach((axis, i) => vec(at + offset + i, [...axis, pose.crown[i]]));
        vec(at + hang, [...pose.hinge, 0]);
        vec(at + hang + 1, [...pose.tongue, bell.tongue.reach]);
      };
      write(scene.poses[b], 0, 6);
      write(past.poses[b], 3, 8);
      const inside = bell.inside;
      const glass = glasses[b];
      vec(at + 10, [...scene.poses[b].pivot, 0.0008]);
      vec(at + 11, [...glass.absorb, glass.lining]);
      vec(at + 12, [...glass.reflect, bell.pleats]);
      vec(at + 13, [...glass.transmit, bell.harmonic]);
      vec(at + 14, [bell.floor, inside[0].y, inside[inside.length - 1].y, bell.bulb]);
      vec(at + 15, [...(scene.furnace ? [0, 0, 0] : lamps[b]), BULB]);
      vec(at + 16, [...glows[b], scene.poses[b].ringing ?? 0]);
    });
  };

  const fill = (encoder, pipeline, groups, views) => {
    const pass = encoder.beginRenderPass({
      colorAttachments: views.map((target) => ({ view: target, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] })),
    });
    pass.setPipeline(pipeline);
    groups.forEach((bound, i) => pass.setBindGroup(i, bound));
    pass.draw(3);
    pass.end();
  };

  // `stride` patches are skipped for each one learned, `rounds` times over.
  const learn = (encoder, { rounds = 1, stride = 4, rays = 6, forget = 0 }) => {
    const passes = Math.min(PASSES, rounds);
    const words = new Uint32Array((STRIDE / 4) * passes);
    for (let i = 0; i < passes; i += 1) {
      const step = learnedSteps + i;
      words.set([stride, step % stride, rays, Math.floor(step / stride)], (STRIDE / 4) * i);
    }
    // Each patch keeps a running average, long enough to be quiet and short
    // enough to follow the bells as they move. The walls stay where they are,
    // so they can remember six times as much.
    const samples = Math.floor(learnedSteps / stride);
    const keep = (lose) => (samples < 2 ? 0 : 1 - Math.max(lose, 1 / (samples * 0.5 + 1)));
    frame[11 * 4 + 1] = keep(forget);
    frame[11 * 4 + 2] = keep(forget / 6);
    learnedSteps += passes;
    device.queue.writeBuffer(passBuffer, 0, words);
    device.queue.writeBuffer(frameBuffer, 0, frame);
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, common);
    pass.setPipeline(gather);
    for (let i = 0; i < passes; i += 1) {
      pass.setBindGroup(1, lightGroup, [i * STRIDE]);
      pass.dispatchWorkgroups(Math.ceil(PATCHES / stride / 32));
    }
    pass.setPipeline(settle);
    pass.setBindGroup(1, lightGroup, [0]);
    pass.dispatchWorkgroups(Math.ceil(PATCHES / 64));
    pass.end();
  };

  // One frame. `moving` is false once everything has stopped, and frames after
  // that are averaged into one still picture.
  const paint = (scene, { moving = true, light = {}, target = null, show: seen = true } = {}) => {
    if (closed || !pictures) return;
    still = moving || fresh ? 1 : still + 1;
    describe(scene, moving);
    const encoder = device.createCommandEncoder();
    learn(encoder, { forget: moving ? 0.03 : 0.004, ...light });
    const side = count % 2;
    fill(encoder, draw, [common, drawGroup], [pictures.nowView, pictures.movedView]);
    fill(encoder, hold, [common, pictures.hold[side]], [pictures.heldViews[side]]);
    pictures.smallViews.forEach((to, level) => fill(encoder, shrink, [pictures.shrink[side][level]], [to]));
    for (let level = pictures.wideViews.length - 1; level >= 0; level -= 1) fill(encoder, spread, [pictures.spread[level]], [pictures.wideViews[level]]);
    const out = seen ? target ?? context?.getCurrentTexture() : null;
    if (out) fill(encoder, show[out.format], [common, pictures.show[side]], [out.createView()]);
    device.queue.submit([encoder.finish()]);
    last = scene;
    fresh = false;
    count += 1;
  };

  // Work out the light before there is anything to look at.
  const warm = (scene, options) => {
    if (!pictures) resize(8, 8);
    describe(scene, true);
    const encoder = device.createCommandEncoder();
    learn(encoder, { rounds: 8, stride: 1, rays: 8, ...options });
    device.queue.submit([encoder.finish()]);
    return device.queue.onSubmittedWorkDone();
  };

  const readBack = async (from, bytes) => {
    const buffer = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    from(encoder, buffer);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const copy = buffer.getMappedRange().slice(0);
    buffer.destroy();
    return copy;
  };

  // The picture as bytes, for stills and for browsers that cannot present.
  const capture = async (scene, options) => {
    const texture = device.createTexture({ size, format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    paint({ ...scene, plain: true }, { ...options, target: texture });
    const row = Math.ceil((size[0] * 4) / 256) * 256;
    const raw = new Uint8Array(await readBack((encoder, buffer) =>
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, size), row * size[1]));
    texture.destroy();
    const data = new Uint8ClampedArray(size[0] * size[1] * 4);
    for (let y = 0; y < size[1]; y += 1) data.set(raw.subarray(y * row, y * row + size[0] * 4), y * size[0] * 4);
    return { width: size[0], height: size[1], data };
  };

  // Every patch of light, as numbers: bells first, then the room.
  const readLight = async (base = 0) => {
    const all = new Float32Array(await readBack((encoder, buffer) =>
      encoder.copyBufferToBuffer(learned, 0, buffer, 0, PATCHES * BASES * VEC4), PATCHES * BASES * VEC4));
    return Float32Array.from({ length: PATCHES * 3 }, (_, i) => all[(Math.floor(i / 3) * BASES + base) * 4 + (i % 3)]);
  };

  return {
    device, paint, resize, warm, capture, readLight,
    get size() { return size; },
    get bright() { return screen.bright; },
    get error() { return failed; },
    forget: () => { learnedSteps = 0; fresh = true; last = null; },
    cut: () => { fresh = true; },
    done: () => device.queue.onSubmittedWorkDone(),
    onLost: (listener) => { onLost = listener; },
    dispose: () => {
      closed = true;
      pictures?.all.forEach((texture) => texture.destroy());
      owned.forEach((thing) => thing.destroy());
      context?.unconfigure();
      device.destroy();
    },
  };
}

export { ROOM, SIDE, FACE, COLS, ROWS };
