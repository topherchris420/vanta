// Temporal anti-aliasing. Each frame the camera is jittered by a
// Halton(2, 3) sub-pixel offset (camera.js); this pass blends the new
// frame into an accumulated history, so edges, thin lines and the traced
// passes' noise resolve over a few frames.
//
// The new frame is the lit picture seen through the haze (the half-
// resolution volumetrics: in-scattered light and transmittance). The
// history is fetched where the surface was last frame (motion vectors,
// dilated to the nearest surface in a 3 x 3, or the camera's own motion for
// the sky) with a Catmull-Rom filter, rescaled for any change of exposure
// (frame.post.x; 0 when there is no history), and clipped toward this
// frame's 3 x 3 neighbourhood in YCoCg (mean +- 1.25 sigma), so what moved
// or was uncovered does not ghost. The blend is weighted by inverse
// luminance, so a single bright sample does not flicker.
const { COLOR, FRAME_STRUCT, RECONSTRUCT, frameBinding } = require("./common");

// The new frame's share of the result.
const BLEND = 0.1;

const code = /* wgsl */ `
${FRAME_STRUCT}
${COLOR}
${frameBinding(0, 0)}
${RECONSTRUCT}
@group(1) @binding(0) var litTex: texture_2d<f32>;
@group(1) @binding(1) var motionTex: texture_2d<f32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var historyTex: texture_2d<f32>;
@group(1) @binding(4) var linearSampler: sampler;
@group(1) @binding(5) var fogTex: texture_2d<f32>;
@group(1) @binding(6) var taaOut: texture_storage_2d<rgba16float, write>;

const BLEND = ${BLEND};

fn toYCoCg(c: vec3f) -> vec3f {
  return vec3f(
    0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
    0.5 * c.r - 0.5 * c.b,
    -0.25 * c.r + 0.5 * c.g - 0.25 * c.b,
  );
}

fn fromYCoCg(c: vec3f) -> vec3f {
  return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
}

// The new frame at a pixel: the lit surface through the haze.
fn current(pixel: vec2i, size: vec2i) -> vec3f {
  let p = clamp(pixel, vec2i(0), size - 1);
  let uv = (vec2f(p) + 0.5) / vec2f(size);
  let fog = textureSampleLevel(fogTex, linearSampler, uv, 0.0);
  return textureLoad(litTex, p, 0).rgb * fog.a + fog.rgb;
}

// Catmull-Rom from five bilinear taps (the corners' weights are dropped).
fn historyAt(uv: vec2f) -> vec3f {
  let size = vec2f(textureDimensions(historyTex));
  let position = uv * size;
  let centre = floor(position - 0.5) + 0.5;
  let f = position - centre;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let p0 = (centre - 1.0) / size;
  let p3 = (centre + 2.0) / size;
  let p12 = (centre + w2 / w12) / size;
  var sum = textureSampleLevel(historyTex, linearSampler, vec2f(p12.x, p0.y), 0.0).rgb * (w12.x * w0.y);
  sum += textureSampleLevel(historyTex, linearSampler, vec2f(p0.x, p12.y), 0.0).rgb * (w0.x * w12.y);
  sum += textureSampleLevel(historyTex, linearSampler, p12, 0.0).rgb * (w12.x * w12.y);
  sum += textureSampleLevel(historyTex, linearSampler, vec2f(p3.x, p12.y), 0.0).rgb * (w3.x * w12.y);
  sum += textureSampleLevel(historyTex, linearSampler, vec2f(p12.x, p3.y), 0.0).rgb * (w12.x * w3.y);
  let weight = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(sum / weight, vec3f(0.0));
}

// Where this pixel's surface was last frame, in uv.
fn previousUv(pixel: vec2i, size: vec2i, uv: vec2f) -> vec2f {
  var nearest = -1.0;
  var at = pixel;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = clamp(pixel + vec2i(x, y), vec2i(0), size - 1);
      let depth = textureLoad(depthTex, tap, 0);
      if (depth > nearest) {
        nearest = depth;
        at = tap;
      }
    }
  }
  if (nearest > 0.0) {
    return uv - textureLoad(motionTex, at, 0).xy;
  }
  // The sky: only the camera turned.
  let far = worldFromDepth(uv, 1e-7) - frame.cameraPos.xyz;
  let clip = frame.prevViewProj * vec4f(frame.cameraPos.xyz + far, 1.0);
  return clip.xy / clip.w * vec2f(0.5, -0.5) + 0.5;
}

@compute @workgroup_size(8, 8) fn cs_taa(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(litTex));
  let pixel = vec2i(id.xy);
  if (pixel.x >= size.x || pixel.y >= size.y) {
    return;
  }
  let uv = (vec2f(pixel) + 0.5) / vec2f(size);
  let now = current(pixel, size);
  var mean = vec3f(0.0);
  var square = vec3f(0.0);
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let c = toYCoCg(select(current(pixel + vec2i(x, y), size), now, x == 0 && y == 0));
      mean += c;
      square += c * c;
    }
  }
  mean /= 9.0;
  let sigma = sqrt(max(square / 9.0 - mean * mean, vec3f(0.0)));
  let lo = mean - 1.25 * sigma;
  let hi = mean + 1.25 * sigma;

  let previous = previousUv(pixel, size, uv);
  var blend = BLEND;
  var history = now;
  if (frame.post.x > 0.0 && all(previous >= vec2f(0.0)) && all(previous <= vec2f(1.0))) {
    // Clip toward the neighbourhood's centre, not per channel.
    let h = toYCoCg(historyAt(previous) * frame.post.x);
    let centre = 0.5 * (lo + hi);
    let extent = max(0.5 * (hi - lo), vec3f(1e-4));
    let offset = h - centre;
    let reach = max(abs(offset.x) / extent.x, max(abs(offset.y) / extent.y, abs(offset.z) / extent.z));
    history = fromYCoCg(select(h, centre + offset / reach, reach > 1.0));
  } else {
    blend = 1.0;
  }
  let a = blend / (1.0 + luminance(now));
  let b = (1.0 - blend) / (1.0 + luminance(history));
  let result = (now * a + history * b) / max(a + b, 1e-6);
  textureStore(taaOut, pixel, vec4f(min(result, vec3f(60000.0)), 1.0));
}
`;

module.exports = {
  code,
  BLEND,
  entryPoints: [{ stage: "compute", name: "cs_taa" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6]],
};
