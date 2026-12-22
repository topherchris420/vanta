// The plate, drawn in WebGL2 with nothing between it and the browser.
//
// One buffer of grains is stepped by transform feedback, lit by five lamps in
// the vertex shader, and drawn as points into a half-float image that is then
// bloomed and printed. The caller owns the clock: `step` moves the sand,
// `draw` shows it, and neither schedules anything.

import modesModel from "./modes";
import shaders from "./shaders";

const { createModeTable } = modesModel;

const SAMPLES = 256;
const FIXED_STEP = 1 / 60;

const compile = (gl, vertex, fragment, feedback) => {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`Plate shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  if (feedback) gl.transformFeedbackVaryings(program, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Plate program: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < count; i += 1) {
    const name = gl.getActiveUniform(program, i).name.replace(/\[0\]$/, "");
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
};

// A small seeded generator, so the same sand is poured on every visit.
const createRandom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const pour = (count) => {
  const random = createRandom(1912);
  const state = new Float32Array(count * 4);
  const seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const r = Math.sqrt(random()) * 0.97;
    const a = random() * Math.PI * 2;
    state[i * 4] = r * Math.cos(a);
    state[i * 4 + 1] = r * Math.sin(a);
    // Most grains rest close to a still line. One in eight is loose dust.
    const bell = Math.sqrt(-2 * Math.log(1 - random() * 0.9999)) * Math.cos(2 * Math.PI * random());
    seed[i * 2] = bell * (random() < 0.125 ? 0.3 : 0.032);
    seed[i * 2 + 1] = random();
  }
  return { state, seed };
};

// A disc as rings of triangles, fine enough to carry eight lobes.
const createDisc = (rings = 72, spokes = 144) => {
  const points = new Float32Array((rings + 1) * (spokes + 1) * 2);
  const indices = new Uint16Array(rings * spokes * 6);
  let p = 0;
  let k = 0;
  for (let i = 0; i <= rings; i += 1) {
    for (let j = 0; j <= spokes; j += 1) {
      const r = (i / rings) * 1.006;
      const a = (j / spokes) * Math.PI * 2;
      points[p++] = r * Math.cos(a);
      points[p++] = r * Math.sin(a);
      if (i < rings && j < spokes) {
        const at = i * (spokes + 1) + j;
        const over = at + spokes + 1;
        indices.set([at, over, at + 1, at + 1, over, over + 1], k);
        k += 6;
      }
    }
  }
  return { points, indices };
};

export function createPlateRenderer(canvas, { harmonics, enamels, grains }) {
  // Every pixel is drawn opaque. The canvas still asks for alpha, because
  // Chromium leaves a hole in an opaque one where a solid layer covers it.
  const gl = canvas.getContext("webgl2", {
    alpha: true, antialias: false, depth: false, stencil: false,
    powerPreference: "high-performance", preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("The plate needs WebGL2.");
  const hdr = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  gl.getExtension("OES_texture_float_linear");

  const simulate = compile(gl, shaders.SIMULATE_VERTEX, shaders.SIMULATE_FRAGMENT, ["vState"]);
  const grain = compile(gl, shaders.GRAIN_VERTEX, shaders.GRAIN_FRAGMENT);
  const surface = compile(gl, shaders.PLATE_VERTEX, shaders.PLATE_FRAGMENT);
  const beam = compile(gl, shaders.BEAM_VERTEX, shaders.BEAM_FRAGMENT);
  const blur = compile(gl, shaders.SCREEN_VERTEX, shaders.BLUR_FRAGMENT);
  const finish = compile(gl, shaders.SCREEN_VERTEX, shaders.FINISH_FRAGMENT);

  const modes = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, modes);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, SAMPLES, harmonics.length, 0, gl.RG, gl.FLOAT, createModeTable(harmonics, SAMPLES));
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);

  const sand = pour(grains);
  const seeds = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
  gl.bufferData(gl.ARRAY_BUFFER, sand.seed, gl.STATIC_DRAW);
  const halves = [0, 1].map(() => {
    const buffer = gl.createBuffer();
    const layout = gl.createVertexArray();
    gl.bindVertexArray(layout);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, sand.state, gl.DYNAMIC_COPY);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    return { buffer, layout };
  });
  const feedback = gl.createTransformFeedback();

  const disc = createDisc();
  const discLayout = gl.createVertexArray();
  const discPoints = gl.createBuffer();
  const discIndices = gl.createBuffer();
  gl.bindVertexArray(discLayout);
  gl.bindBuffer(gl.ARRAY_BUFFER, discPoints);
  gl.bufferData(gl.ARRAY_BUFFER, disc.points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, discIndices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, disc.indices, gl.STATIC_DRAW);
  const blank = gl.createVertexArray();
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  const images = [];
  const createImage = () => {
    const image = { texture: gl.createTexture(), frame: gl.createFramebuffer(), width: 0, height: 0 };
    images.push(image);
    return image;
  };
  const sizeImage = (image, width, height) => {
    image.width = Math.max(1, width);
    image.height = Math.max(1, height);
    gl.bindTexture(gl.TEXTURE_2D, image.texture);
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, image.width, image.height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, image.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image.texture, 0);
  };
  const scene = createImage();
  const near = [createImage(), createImage()];
  const wide = [createImage(), createImage()];

  const levels = new Float32Array(5);
  const phases = new Float32Array(5);
  const places = new Float32Array(harmonics);
  const colors = new Float32Array(enamels.flat());
  let front = 0;
  let eye = 0;
  let clock = 0;
  let ratio = 1;
  let share = 1;

  const setField = ({ uniforms }) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, modes);
    gl.uniform1i(uniforms.uModes, 0);
    gl.uniform1fv(uniforms.uLevel, levels);
    gl.uniform1fv(uniforms.uPhase, phases);
    gl.uniform1fv(uniforms.uHarmonic, places);
    gl.uniform1f(uniforms.uEye, eye);
  };

  const resize = (width, height, pixelRatio) => {
    ratio = pixelRatio;
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (canvas.width === w && canvas.height === h && scene.width === w) return;
    canvas.width = w;
    canvas.height = h;
    sizeImage(scene, w, h);
    near.forEach((image) => sizeImage(image, w >> 2, h >> 2));
    wide.forEach((image) => sizeImage(image, w >> 4, h >> 4));
  };

  // Moves the sand by one sixtieth of a second.
  const step = ({ kick = 0, finger = null } = {}) => {
    clock = (clock + FIXED_STEP) % 97;
    const { program, uniforms } = simulate;
    gl.useProgram(program);
    setField(simulate);
    gl.uniform1f(uniforms.uDt, FIXED_STEP);
    gl.uniform1f(uniforms.uClock, clock);
    gl.uniform1f(uniforms.uKick, kick);
    gl.uniform4f(uniforms.uFinger, finger?.x ?? 9, finger?.y ?? 9, finger?.press ?? 0, 0);
    gl.bindVertexArray(halves[front].layout);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, halves[1 - front].buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, Math.floor(grains * share));
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    front = 1 - front;
  };

  const setStage = ({ uniforms }, pose) => {
    gl.uniform2f(uniforms.uView, canvas.width / 2, canvas.height / 2);
    gl.uniform2f(uniforms.uCentre, pose.x * ratio - canvas.width / 2, canvas.height / 2 - pose.y * ratio);
    gl.uniform1f(uniforms.uRadius, pose.radius * ratio);
    gl.uniform1f(uniforms.uTilt, pose.tilt);
    gl.uniform1f(uniforms.uTurn, pose.turn);
    gl.uniform3fv(uniforms.uLamp, pose.lamps);
    gl.uniform3fv(uniforms.uEnamel, colors);
    gl.uniform1fv(uniforms.uLit, pose.lit);
  };

  const pass = (target, { program, uniforms }, source, setup) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null);
    gl.viewport(0, 0, target ? target.width : canvas.width, target ? target.height : canvas.height);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.uniform1i(uniforms.uImage, 0);
    setup?.(uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const draw = (pose) => {
    const shown = Math.floor(grains * share);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.frame);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    gl.useProgram(surface.program);
    setField(surface);
    setStage(surface, pose);
    gl.uniform1f(surface.uniforms.uGain, 1);
    gl.bindVertexArray(discLayout);
    // Light only adds up here, so the far side of a crest would show through.
    gl.enable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, disc.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);

    if (eye > 0.002) {
      gl.useProgram(beam.program);
      setStage(beam, pose);
      gl.uniform1f(beam.uniforms.uEye, eye);
      gl.bindVertexArray(blank);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.useProgram(grain.program);
    setField(grain);
    setStage(grain, pose);
    // The same light falls on the same plate however many grains carry it, so
    // each is dimmer when there are more of them, and brighter on a bigger plate.
    const size = Math.max(1, pose.radius * ratio * 0.0026);
    const cover = (pose.radius * ratio) ** 2 / (shown * size * size);
    gl.uniform1f(grain.uniforms.uGrain, size);
    gl.uniform1f(grain.uniforms.uAperture, pose.aperture * pose.radius * ratio);
    gl.uniform1f(grain.uniforms.uHop, pose.hop);
    gl.uniform1f(grain.uniforms.uClock, clock);
    gl.uniform1f(grain.uniforms.uGain, 0.115 * cover);
    gl.bindVertexArray(halves[front].layout);
    gl.drawArrays(gl.POINTS, 0, shown);
    gl.disable(gl.BLEND);

    gl.bindVertexArray(blank);
    const step2 = (image, x, y) => (uniforms) => gl.uniform2f(uniforms.uStep, x / image.width, y / image.height);
    pass(near[0], blur, scene, step2(near[0], 1, 0));
    pass(near[1], blur, near[0], step2(near[0], 0, 1));
    pass(wide[0], blur, near[1], step2(wide[0], 1, 0));
    pass(wide[1], blur, wide[0], step2(wide[0], 0, 1));
    pass(wide[0], blur, wide[1], step2(wide[0], 2, 0));
    pass(wide[1], blur, wide[0], step2(wide[0], 0, 2));
    pass(null, finish, scene, (uniforms) => {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, near[1].texture);
      gl.uniform1i(uniforms.uNear, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, wide[1].texture);
      gl.uniform1i(uniforms.uWide, 2);
      gl.uniform1f(uniforms.uClock, clock);
      gl.uniform1f(uniforms.uFade, pose.light);
    });
    gl.bindVertexArray(null);
  };

  const dispose = () => {
    images.forEach(({ texture, frame }) => {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(frame);
    });
    halves.forEach(({ buffer, layout }) => {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(layout);
    });
    [seeds, discPoints, discIndices].forEach((buffer) => gl.deleteBuffer(buffer));
    [discLayout, blank].forEach((layout) => gl.deleteVertexArray(layout));
    [simulate, grain, surface, beam, blur, finish].forEach(({ program }) => gl.deleteProgram(program));
    gl.deleteTransformFeedback(feedback);
    gl.deleteTexture(modes);
  };

  return {
    levels, phases, resize, step, draw, dispose,
    // How far the eye is open: 0 is the chord's standing wave, 1 the iris.
    setEye: (value) => { eye = Math.min(1, Math.max(0, value)); },
    // Fewer grains, same picture: the governor asks for this, never the visitor.
    setShare: (value) => { share = Math.min(1, Math.max(0.2, value)); },
  };
}
