// The light meter's histogram (lib/obscura/metering.js reads it). A grid of
// points over the picture as it will be shown (anti-aliased, through the
// haze), each the luminance in nits (the picture divided by the exposure it
// was drawn at), weighted toward the centre and
// sorted into 256 log2 bins: bin 0 black, 1 to 255 from 2^minLog2 to
// 2^maxLog2 nits. Each workgroup gathers its own counts first, then adds
// them into the shared histogram.
//
// Three more tallies after the bins (LIGHT_TALLIES) sum the colour of the
// light: what each matte point sends back over its own colour, every point's
// brought to the same brightness first, for the white balance.
const { COLOR, FRAME_STRUCT, frameBinding } = require("./common");
const { HISTOGRAM, METER } = require("../metering");

// Points metered: a 16:9 grid, whatever the picture's size.
const GRID = [160, 90];
// Weights are integers in the histogram: a point's weight times this.
const WEIGHT_SCALE = 1024;
const LIGHT_TALLIES = 3;
const LIGHT_SCALE = 256;

const f = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));

const code = /* wgsl */ `
${FRAME_STRUCT}
${COLOR}
${frameBinding(0, 0)}
@group(1) @binding(0) var picture: texture_2d<f32>;
@group(1) @binding(1) var<storage, read_write> histogram: array<atomic<u32>, ${HISTOGRAM.bins + LIGHT_TALLIES}>;
@group(1) @binding(2) var albedoTex: texture_2d<f32>;
@group(1) @binding(3) var normalTex: texture_2d<f32>;

const GRID = vec2u(${GRID[0]}u, ${GRID[1]}u);
const BINS = ${HISTOGRAM.bins}u;
const MIN_LOG2 = ${f(HISTOGRAM.minLog2)};
const MAX_LOG2 = ${f(HISTOGRAM.maxLog2)};

var<workgroup> counts: array<atomic<u32>, ${HISTOGRAM.bins}>;

fn binOf(l: f32) -> u32 {
  if (!(l > exp2(MIN_LOG2))) {
    return 0u;
  }
  let t = (log2(l) - MIN_LOG2) / (MAX_LOG2 - MIN_LOG2);
  return u32(clamp(round(t * f32(BINS - 2u)) + 1.0, 1.0, f32(BINS - 1u)));
}

// As metering.js's meterWeight: v runs down the frame.
fn meterWeight(uv: vec2f) -> f32 {
  let x = (uv.x * 2.0 - 1.0) / ${f(METER.sigmaX)};
  let y = (1.0 - uv.y * 2.0 - (${f(METER.centerY)})) / ${f(METER.sigmaY)};
  return ${f(METER.edgeWeight)} + (1.0 - ${f(METER.edgeWeight)}) * exp(-0.5 * (x * x + y * y));
}

@compute @workgroup_size(16, 16) fn cs_histogram(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) slot: u32) {
  atomicStore(&counts[slot], 0u);
  workgroupBarrier();
  if (id.x < GRID.x && id.y < GRID.y) {
    let uv = (vec2f(id.xy) + 0.5) / vec2f(GRID);
    let size = vec2f(textureDimensions(picture));
    let pixel = vec2i(min(uv * size, size - 1.0));
    let seen = textureLoad(picture, pixel, 0).rgb;
    let nits = luminance(seen) / frame.time.w;
    atomicAdd(&counts[binOf(nits)], u32(meterWeight(uv) * ${f(WEIGHT_SCALE)}));
    // Unlit pixels and the sky have a black albedo; metal and gloss show
    // the room, not its light.
    let albedo = textureLoad(albedoTex, pixel, 0).rgb;
    let surface = textureLoad(normalTex, pixel, 0);
    if (min(albedo.r, min(albedo.g, albedo.b)) > 0.04 && surface.w < 0.5 && surface.z > 0.35) {
      let light = seen / albedo;
      let even = light / max(luminance(light), 1e-6);
      for (var k = 0u; k < 3u; k += 1u) {
        atomicAdd(&histogram[BINS + k], u32(clamp(even[k], 0.0, 8.0) * ${f(LIGHT_SCALE)}));
      }
    }
  }
  workgroupBarrier();
  let count = atomicLoad(&counts[slot]);
  if (count > 0u) {
    atomicAdd(&histogram[slot], count);
  }
}
`;

module.exports = {
  code,
  GRID,
  LIGHT_TALLIES,
  WEIGHT_SCALE,
  entryPoints: [{ stage: "compute", name: "cs_histogram" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3]],
};
