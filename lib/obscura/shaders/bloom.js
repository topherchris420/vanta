// Bloom, energy-conserving: the light a real lens and eye scatter around
// bright things, not a glow added over a threshold. The anti-aliased
// picture is halved six times (each step a 13-tap filter that keeps the
// average, Jimenez 2014), then built back up, each level a tent-filtered
// copy of the one below plus its own; the result, divided by the number of
// levels, is the picture blurred at every scale. Each level enters the
// chain with its own weight (weights.x; weights.y for the bottom level,
// which the first step up reads as its source), so the sum can follow a
// spread function (../glare.js) rather than weigh every scale alike. The
// output pass takes the weights' total out of the sharp picture and adds
// the chain, so the light it moves is light taken from where it was.
const { FRAME_STRUCT, frameBinding } = require("./common");

const LEVELS = 8;

const code = /* wgsl */ `
${FRAME_STRUCT}
${frameBinding(0, 0)}
@group(1) @binding(0) var source: texture_2d<f32>;
@group(1) @binding(1) var linearSampler: sampler;
@group(1) @binding(2) var targetTex: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var own: texture_2d<f32>;
// x: this level's weight; y: the weight of the source (the bottom level when
// the source is down's last, else 1: the chain below is weighted already).
@group(1) @binding(4) var<uniform> weights: vec4f;

fn tap(uv: vec2f) -> vec3f {
  return textureSampleLevel(source, linearSampler, uv, 0.0).rgb;
}

@compute @workgroup_size(8, 8) fn cs_down(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(targetTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let t = 1.0 / vec2f(textureDimensions(source));
  let a = tap(uv + t * vec2f(-2.0, -2.0));
  let b = tap(uv + t * vec2f(0.0, -2.0));
  let c = tap(uv + t * vec2f(2.0, -2.0));
  let d = tap(uv + t * vec2f(-2.0, 0.0));
  let e = tap(uv);
  let f = tap(uv + t * vec2f(2.0, 0.0));
  let g = tap(uv + t * vec2f(-2.0, 2.0));
  let h = tap(uv + t * vec2f(0.0, 2.0));
  let i = tap(uv + t * vec2f(2.0, 2.0));
  let j = tap(uv + t * vec2f(-1.0, -1.0));
  let k = tap(uv + t * vec2f(1.0, -1.0));
  let l = tap(uv + t * vec2f(-1.0, 1.0));
  let m = tap(uv + t * vec2f(1.0, 1.0));
  let result = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  textureStore(targetTex, vec2i(id.xy), vec4f(result, 1.0));
}

// source: the level below, built up; own: this level on the way down.
@compute @workgroup_size(8, 8) fn cs_up(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(targetTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let t = 1.0 / vec2f(textureDimensions(source));
  var blurred = tap(uv) * 4.0;
  blurred += (tap(uv + vec2f(-t.x, 0.0)) + tap(uv + vec2f(t.x, 0.0)) + tap(uv + vec2f(0.0, -t.y)) + tap(uv + vec2f(0.0, t.y))) * 2.0;
  blurred += tap(uv - t) + tap(uv + t) + tap(uv + vec2f(-t.x, t.y)) + tap(uv + vec2f(t.x, -t.y));
  let built = blurred / 16.0 * weights.y + textureLoad(own, vec2i(id.xy), 0).rgb * weights.x;
  textureStore(targetTex, vec2i(id.xy), vec4f(built, 1.0));
}
`;

module.exports = {
  code,
  LEVELS,
  entryPoints: [
    { stage: "compute", name: "cs_down" },
    { stage: "compute", name: "cs_up" },
  ],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4]],
};
