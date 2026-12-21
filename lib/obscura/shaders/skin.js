// Light under skin (Jimenez et al. 2015, separable subsurface scattering):
// the lighting pass leaves skin's diffuse light out of the picture and
// writes it, over the root of the albedo, to a target of its own. Here it
// is blurred across the screen, along x then y, by the measured diffusion
// profile (skin.js), each tap as many pixels away as its millimetres span at
// the pixel's distance; then the albedo's other root goes back on and the
// light is added over the lit picture. A tap off the skin, or across a
// step in depth (an ear in front of a cheek), takes the centre's light
// instead, so nothing behind a face bleeds into it.
const { CONSTANTS, FRAME_STRUCT, RECONSTRUCT, frameBinding } = require("./common");
const { skinKernel } = require("../skin");

const KERNEL = skinKernel();
const TAPS = KERNEL.length / 4;
// The step in depth (metres) past which a tap is another surface.
const STEP = 0.005;

const f = (value) => value.toFixed(6);
const kernelConstant = () => {
  const taps = [];
  for (let i = 0; i < TAPS; i++) {
    taps.push(`vec4f(${f(KERNEL[i * 4])}, ${f(KERNEL[i * 4 + 1])}, ${f(KERNEL[i * 4 + 2])}, ${f(KERNEL[i * 4 + 3])})`);
  }
  return `const KERNEL = array<vec4f, ${TAPS}>(\n  ${taps.join(",\n  ")},\n);`;
};

// The blur shared by both directions; skinTex and depthTex are each
// program's own bindings.
const BLUR = /* wgsl */ `
${kernelConstant()}

fn distanceAt(pixel: vec2i, size: vec2i) -> f32 {
  let depth = textureLoad(depthTex, pixel, 0);
  let uv = (vec2f(pixel) + 0.5) / vec2f(size);
  return length(worldFromDepth(uv, depth) - frame.cameraPos.xyz);
}

fn scatter(pixel: vec2i, direction: vec2f) -> vec4f {
  let centre = textureLoad(skinTex, pixel, 0);
  if (centre.a < 0.5) {
    return vec4f(0.0);
  }
  let size = vec2i(textureDimensions(skinTex));
  let distance = distanceAt(pixel, size);
  // frame.extra.y is the angle a pixel spans; a millimetre at this
  // distance is so many pixels.
  let pixelsPerMm = 0.001 / max(frame.extra.y * distance, 1e-9);
  var sum = vec3f(0.0);
  for (var i = 0; i < ${TAPS}; i++) {
    let k = KERNEL[i];
    let tap = clamp(pixel + vec2i(round(direction * k.x * pixelsPerMm)), vec2i(0), size - 1);
    let tapped = textureLoad(skinTex, tap, 0);
    var light = centre.rgb;
    if (tapped.a > 0.5) {
      let gap = abs(distanceAt(tap, size) - distance);
      light = mix(tapped.rgb, centre.rgb, clamp(gap / ${STEP}, 0.0, 1.0));
    }
    sum += light * k.yzw;
  }
  return vec4f(sum, 1.0);
}
`;

const blurCode = /* wgsl */ `
${FRAME_STRUCT}
${frameBinding(0, 0)}
${CONSTANTS}
${RECONSTRUCT}
@group(1) @binding(0) var skinTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var blurred: texture_storage_2d<rgba16float, write>;
${BLUR}
@compute @workgroup_size(8, 8)
fn cs_blur(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(skinTex);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  textureStore(blurred, vec2i(id.xy), scatter(vec2i(id.xy), vec2f(1.0, 0.0)));
}
`;

const compositeCode = /* wgsl */ `
${FRAME_STRUCT}
${frameBinding(0, 0)}
${CONSTANTS}
${RECONSTRUCT}
@group(1) @binding(0) var skinTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var albedoTex: texture_2d<f32>;
${BLUR}
struct Out {
  @builtin(position) position: vec4f,
}

@vertex fn vs_main(@builtin(vertex_index) index: u32) -> Out {
  var out: Out;
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  out.position = vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
  return out;
}

// Added over the lit picture (blend one, one).
@fragment fn fs_composite(in: Out) -> @location(0) vec4f {
  let pixel = vec2i(in.position.xy);
  let light = scatter(pixel, vec2f(0.0, 1.0));
  if (light.a < 0.5) {
    return vec4f(0.0);
  }
  let root = sqrt(max(textureLoad(albedoTex, pixel, 0).rgb, vec3f(1e-4)));
  return vec4f(light.rgb * root, 0.0);
}
`;

module.exports = {
  STEP,
  TAPS,
  programs: [
    {
      code: blurCode,
      entryPoints: [{ stage: "compute", name: "cs_blur" }],
      bindings: [[0, 0], [1, 0], [1, 1], [1, 2]],
    },
    {
      code: compositeCode,
      entryPoints: [
        { stage: "vertex", name: "vs_main" },
        { stage: "fragment", name: "fs_composite" },
      ],
      bindings: [[0, 0], [1, 0], [1, 1], [1, 2]],
    },
  ],
};
