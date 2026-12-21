// The last pass: the exposed picture through the film curve onto the canvas.
// White balance (whiteBalance.js) and local tone mapping (localTone.js) come
// first, when the bridge asks for them; then as before:
// Bloom mixed in, Khronos PBR Neutral, a faint cos^4 lens vignette, and
// half-a-code-value dither against banding. The foreign layer is added
// before the curve. On an HDR canvas (frame.extra.z > 1) the curve's
// shoulder rises to the display's headroom and the result stays above 1.
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, frameBinding } = require("./common");
const { GRID } = require("./localTone");

const f = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));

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
    let luminance = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    spread = c * max(1.0 - frame.post.y / max(luminance, 1e-6), 0.0);
  }
  c = c - spread * frame.extra.w + bloom;
  if (frame.extra.x > 0.0) {
    c += srgbToLinear(textureSampleLevel(foreignTex, linearSampler, in.uv, 0.0).rgb) * frame.extra.x;
  }
  if (develop.tone.x + develop.tone.y > 0.0) {
    c *= localGain(in.uv, dot(max(c, vec3f(0.0)), vec3f(0.2126, 0.7152, 0.0722)));
  }
  c = vec3f(dot(develop.balance0.xyz, c), dot(develop.balance1.xyz, c), dot(develop.balance2.xyz, c));
  let centred = (in.uv - 0.5) * vec2f(frame.viewport.x / frame.viewport.y, 1.0);
  let cosine = 1.0 / sqrt(1.0 + dot(centred, centred) * 0.55);
  c *= mix(1.0, pow(cosine, 4.0), 0.24);
  let headroom = max(frame.extra.z, 1.0);
  c = neutral(max(c, vec3f(0.0)), headroom);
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
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5]],
};
