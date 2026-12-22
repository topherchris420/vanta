// The last pass: the exposed picture through the film curve onto the canvas.
// Bloom mixed in, then the camera (lib/obscura/film.js, its uniform at
// group 1 binding 6): white balance, rod vision where the light is too dim
// for cones, shot noise. Then, when the bridge asks for them, local tone
// mapping (localTone.js) and the balance the engine meters for itself
// (whiteBalance.js). A faint cos^4 lens vignette, the curve, and
// half-a-code-value dither against banding. The foreign layer is added
// before the curve. The curve is AgX when the camera asks for it on an SDR
// canvas, Khronos PBR Neutral otherwise; on an HDR canvas (frame.extra.z >
// 1) Neutral's shoulder rises to the display's headroom and the result
// stays above 1. Without a camera the uniform is the identity with every
// effect off.
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, frameBinding } = require("./common");
const film = require("../film");
const { GRID } = require("./localTone");

const f = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));
const vec3 = (values) => `vec3f(${values.map(String).join(", ")})`;
const mat3 = (columns) => `mat3x3f(${columns.map((column) => column.map(String).join(", ")).join(", ")})`;
// A faint cool cast to what rods alone see, at unit luminance.
const NIGHT = [0.96, 1.0, 1.05];
const NIGHT_LUMINANCE = 0.2126 * NIGHT[0] + 0.7152 * NIGHT[1] + 0.0722 * NIGHT[2];

const code = /* wgsl */ `
${FRAME_STRUCT}
${CONSTANTS}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
@group(1) @binding(0) var picture: texture_2d<f32>;
@group(1) @binding(1) var bloomTex: texture_2d<f32>;
@group(1) @binding(2) var linearSampler: sampler;
// What the WebGL renderer drew for objects Obscura does not translate,
// display-referred; frame.extra.x is its gain (0 when nothing foreign is in view).
@group(1) @binding(3) var foreignTex: texture_2d<f32>;
@group(1) @binding(4) var toneGrid: texture_3d<f32>;
// balance: the white balance's rows. tone: how far regions brighter and
// darker than the middle are brought toward it (0 to 1); z, the grey they
// are measured from.
struct Develop {
  balance0: vec4f,
  balance1: vec4f,
  balance2: vec4f,
  tone: vec4f,
}
@group(1) @binding(5) var<uniform> develop: Develop;

// film.js's cameraUniform: white balance; then curve (1 AgX), the gain into
// it, the grain's well in photons at full scale (0 none), how far colour
// fades to rod vision (0 to 1).
struct Camera {
  whiteBalance: mat3x3f,
  film: vec4f,
  // The print: contrast, saturation.
  look: vec4f,
}
@group(1) @binding(6) var<uniform> camera: Camera;

struct Out {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: Out;
  out.position = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(p.x, 1.0 - p.y);
  return out;
}

// PBR Neutral with its compression starting below a peak of \`white\`.
fn neutral(colour: vec3f, white: f32) -> vec3f {
  let start = 0.8 - 0.04;
  let desaturation = 0.15;
  let x = min(colour.r, min(colour.g, colour.b));
  let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
  var c = (colour - offset) / white;
  let peak = max(c.r, max(c.g, c.b));
  if (peak < start) {
    return c * white;
  }
  let d = 1.0 - start;
  let newPeak = 1.0 - d * d / (peak + d - start);
  c *= newPeak / peak;
  let g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(c, vec3f(newPeak), g) * white;
}

// AgX: scene-referred linear (middle grey 0.18) to display-referred linear.
const TO_REC2020 = ${mat3(film.REC709_TO_REC2020_COLUMNS)};
const FROM_REC2020 = ${mat3(film.REC2020_TO_REC709_COLUMNS)};
const AGX_INSET = ${mat3(film.AGX_INSET_COLUMNS)};
const AGX_OUTSET = ${mat3(film.AGX_OUTSET_COLUMNS)};
const AGX_MIN_EV = ${film.AGX_WINDOW.minEv};
const AGX_MAX_EV = ${film.AGX_WINDOW.maxEv};
fn agxContrast(x: vec3f) -> vec3f {
  var y = vec3f(${film.AGX_CONTRAST[0]});
${film.AGX_CONTRAST.slice(1).map((coefficient) => `  y = y * x + vec3f(${coefficient});`).join("\n")}
  return y;
}
fn agx(colour: vec3f) -> vec3f {
  let ev = clamp(log2(max(AGX_INSET * (TO_REC2020 * colour), vec3f(1e-10))), vec3f(AGX_MIN_EV), vec3f(AGX_MAX_EV));
  let curve = agxContrast((ev - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV));
  let printed = pow(max(curve, vec3f(0.0)), vec3f(camera.look.x));
  let grey = dot(printed, vec3f(0.2126, 0.7152, 0.0722));
  let shaped = grey + camera.look.y * (printed - grey);
  return clamp(FROM_REC2020 * pow(max(AGX_OUTSET * shaped, vec3f(0.0)), vec3f(2.2)), vec3f(0.0), vec3f(1.0));
}

// Rods alone below ${film.MESOPIC.scotopic} nits, cones alone above ${film.MESOPIC.photopic}.
fn mesopicWeight(nits: f32) -> f32 {
  let low = log2(${film.MESOPIC.scotopic});
  let high = log2(${film.MESOPIC.photopic});
  return 1.0 - smoothstep(0.0, 1.0, (log2(max(nits, 1e-12)) - low) / (high - low));
}
const SCOTOPIC = ${vec3(film.SCOTOPIC_RGB)};
const NIGHT = ${vec3(NIGHT.map((c) => c / NIGHT_LUMINANCE))};

// The gain that brings the region a pixel belongs to toward the middle.
fn localGain(uv: vec2f, l: f32) -> f32 {
  let level = log2(max(l, 1e-6));
  let t = clamp((level - (${f(GRID.minLog2)})) / ${f(GRID.maxLog2 - GRID.minLog2)}, 0.0, 1.0);
  let cell = textureSampleLevel(toneGrid, linearSampler, vec3f(uv, t), 0.0).xy;
  if (cell.y <= 1e-4) {
    return 1.0;
  }
  let region = cell.x / cell.y * ${f(GRID.maxLog2 - GRID.minLog2)} + (${f(GRID.minLog2)});
  let above = region - log2(develop.tone.z);
  // Nothing within half a stop of the middle, all of it two stops out; no
  // more than three stops lifted, so black stays black.
  let share = select(develop.tone.y, develop.tone.x, above > 0.0) * smoothstep(0.3, 2.0, abs(above));
  return exp2(clamp(-above * share, -6.0, 3.0));
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  var c = textureSampleLevel(picture, linearSampler, in.uv, 0.0).rgb;
  // The bloom chain sums its weighted levels; frame.extra.w is the weights'
  // total, the share of the spreadable light (all of it, or what is above
  // frame.post.y) the chain took from the sharp picture.
  let bloom = textureSampleLevel(bloomTex, linearSampler, in.uv, 0.0).rgb;
  var spread = c;
  if (frame.post.y > 0.0) {
    spread = c * max(1.0 - frame.post.y / max(luminance(c), 1e-6), 0.0);
  }
  c = c - spread * frame.extra.w + bloom;
  let raw = max(c, vec3f(0.0));
  c = max(camera.whiteBalance * raw, vec3f(0.0));
  if (camera.film.w > 0.0) {
    // What rods see has no colour: the scotopic luminance, faintly cool.
    let rods = mesopicWeight(luminance(raw) / frame.time.w);
    c = mix(c, dot(SCOTOPIC, raw) * NIGHT, rods * camera.film.w);
  }
  if (camera.film.z > 0.0) {
    // Shot noise in luminance: relative noise 1 / sqrt(photons).
    let u = random2(vec3u(vec2u(in.position.xy), frame.counts.y * 7u + 1u));
    let gaussian = sqrt(-2.0 * log(max(u.x, 1e-7))) * cos(TAU * u.y);
    let sigma = min(${film.GRAIN.cap}, inverseSqrt(max(luminance(c) * camera.film.z, 1e-6)));
    c *= max(1.0 + gaussian * sigma, 0.0);
  }
  if (develop.tone.x + develop.tone.y > 0.0) {
    c *= localGain(in.uv, dot(max(c, vec3f(0.0)), vec3f(0.2126, 0.7152, 0.0722)));
  }
  c = vec3f(dot(develop.balance0.xyz, c), dot(develop.balance1.xyz, c), dot(develop.balance2.xyz, c));
  let centred = (in.uv - 0.5) * vec2f(frame.viewport.x / frame.viewport.y, 1.0);
  let cosine = 1.0 / sqrt(1.0 + dot(centred, centred) * 0.55);
  c *= mix(1.0, pow(cosine, 4.0), 0.24);
  let headroom = max(frame.extra.z, 1.0);
  if (camera.film.x > 0.5 && headroom <= 1.0) {
    c = agx(max(c, vec3f(0.0)) * camera.film.y);
  } else {
    c = neutral(max(c, vec3f(0.0)), headroom);
  }
  // Already as it should look on the display, so past the film and its curve.
  if (frame.extra.x > 0.0) {
    c += srgbToLinear(textureSampleLevel(foreignTex, linearSampler, in.uv, 0.0).rgb) * frame.extra.x;
  }
  var encoded = linearToSrgb(max(c, vec3f(0.0)));
  let noise = random2(vec3u(vec2u(in.position.xy), frame.counts.y)).x - 0.5;
  encoded += noise / 255.0;
  return vec4f(encoded, 1.0);
}
`;

module.exports = {
  code,
  entryPoints: [
    { stage: "vertex", name: "vs_main" },
    { stage: "fragment", name: "fs_main" },
  ],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6]],
};
