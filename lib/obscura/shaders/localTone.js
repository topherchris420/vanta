// Local tone mapping's half that measures: a bilateral grid (Chen, Paris and
// Durand 2007) of the picture's log luminance. Each cell holds what a patch
// of the picture averages among pixels near one brightness, so looking a
// pixel up in it gives the brightness of the region it belongs to and not
// of what lies across an edge. The output pass (shaders/output.js) brings
// that regional brightness toward the middle and leaves the detail over it
// alone, as an eye does looking from a dim room to its window.
//
// cs_splat drops every STEP-th pixel into its cell; cs_blur smooths the grid
// and writes it as (sum, weight), which filters correctly when sampled.
const { COLOR, FRAME_STRUCT, frameBinding } = require("./common");

const GRID = { width: 32, height: 18, depth: 20, minLog2: -14, maxLog2: 11 };
const STEP = 3;
const f = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));
const CELLS = GRID.width * GRID.height * GRID.depth;

const code = /* wgsl */ `
${FRAME_STRUCT}
${COLOR}
${frameBinding(0, 0)}
@group(1) @binding(0) var picture: texture_2d<f32>;
@group(1) @binding(1) var<storage, read_write> cells: array<atomic<u32>, ${CELLS * 2}>;
@group(1) @binding(2) var gridOut: texture_storage_3d<rgba16float, write>;

const GRID = vec3i(${GRID.width}, ${GRID.height}, ${GRID.depth});
const MIN_LOG2 = ${f(GRID.minLog2)};
const RANGE = ${f(GRID.maxLog2 - GRID.minLog2)};

fn cellIndex(c: vec3i) -> u32 {
  return u32(c.x + GRID.x * (c.y + GRID.y * c.z)) * 2u;
}

@compute @workgroup_size(8, 8) fn cs_splat(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(picture);
  let pixel = id.xy * ${STEP}u + 1u;
  if (pixel.x >= size.x || pixel.y >= size.y) {
    return;
  }
  let l = luminance(textureLoad(picture, vec2i(pixel), 0).rgb);
  let t = clamp((log2(max(l, 1e-6)) - MIN_LOG2) / RANGE, 0.0, 1.0);
  let at = vec3f((vec2f(pixel) + 0.5) / vec2f(size), t) * vec3f(GRID);
  let index = cellIndex(min(vec3i(at), GRID - 1));
  atomicAdd(&cells[index], u32(t * 1024.0 + 0.5));
  atomicAdd(&cells[index + 1u], 1u);
}

@compute @workgroup_size(4, 4, 4) fn cs_blur(@builtin(global_invocation_id) id: vec3u) {
  let here = vec3i(id);
  if (any(here >= GRID)) {
    return;
  }
  var sum = 0.0;
  var weight = 0.0;
  for (var z = -2; z <= 2; z += 1) {
    for (var y = -2; y <= 2; y += 1) {
      for (var x = -2; x <= 2; x += 1) {
        let c = here + vec3i(x, y, z);
        if (any(c < vec3i(0)) || any(c >= GRID)) {
          continue;
        }
        let k = exp(-0.35 * f32(x * x + y * y) - 0.6 * f32(z * z));
        let index = cellIndex(c);
        sum += f32(atomicLoad(&cells[index])) / 1024.0 * k;
        weight += f32(atomicLoad(&cells[index + 1u])) * k;
      }
    }
  }
  textureStore(gridOut, here, vec4f(sum / 64.0, weight / 64.0, 0.0, 0.0));
}
`;

module.exports = {
  code,
  GRID,
  STEP,
  CELLS,
  entryPoints: [{ stage: "compute", name: "cs_splat" }, { stage: "compute", name: "cs_blur" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2]],
};
