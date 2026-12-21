// Diffuse global illumination for each pixel, at half resolution. The probes
// (probes.js) carry light around the building but stand half a metre apart:
// read directly, they blur the shade under a table and mottle a wall near a
// sunlit patch. Here the last bounce before the eye is traced instead.
//
// cs_gather: each half-resolution pixel takes one of the four full-resolution
// pixels under it (a different one each frame), sends one ray into the
// cosine lobe over its surface, and shades what it lands on: the sun, a lamp,
// and the probes for every bounce before that. A ray that misses sees the
// sky, so each pixel knows how much window it faces. What it returns is
// already the cosine-weighted mean radiance, as sampleIrradiance's is.
//
// One ray in a hundred finds the sunlit patch that lights a whole room, so
// paths are shared (ReSTIR GI, Ouyang et al. 2021): each pixel keeps a
// reservoir, the one path worth most out of those it has weighed over the
// last frames, and cs_reuse weighs its neighbours' as well, correcting for
// where each was found and checking with a ray that it can be seen from here.
// A good path found once then lights every pixel it reaches.
//
// cs_accumulate: averages the rays over frames where the same surface was
// there before (reprojected, normal and distance alike). Where it was not,
// the pixel opens with the probes' answer, counted as PRIOR rays: an
// uncovered wall starts plausible and sharpens, rather than starting as
// noise. Keeps the second moment too, which says how noisy the mean is.
//
// cs_filter: an edge-stopping à-trous wavelet (Dammertz 2010), guided by
// that variance as SVGF is (Schied 2017): five passes of a 3 x 3 kernel, the
// taps twice as far apart each time. As the rays add up the variance falls
// and the filter lets go, so a picture held still sharpens on its own.
const { COLOR, CONSTANTS, FRAME_STRUCT, NOISE, OCTAHEDRAL, RECONSTRUCT, frameBinding } = require("./common");
const { TRACED_BINDINGS, TRACED_SCENE } = require("./tracedScene");

// Rays a pixel remembers while the camera moves and once it is still.
const HISTORY = { moving: 48, still: 512 };
const PRIOR = 6;
const FILTER_PASSES = 5;
// Frames of paths a reservoir stands for, the neighbours it borrows from
// (more while it is young: just uncovered, or the light just changed),
// how far off they are (half-resolution pixels), and the brightest path kept
// as a multiple of the probes' light.
const REMEMBERED = 12;
const NEIGHBOURS = { settled: 4, young: 10 };
const REACH = 14;
const BRIGHTEST = 256;
// A kept path answers for a pixel, and its neighbours, for many frames, so
// the rays an average has counted are not that many separate answers. The
// error the filter works to allows for it, and never falls below this share
// of the light for one set of paths.
const LEAST_SPREAD = 0.7;

const shared = /* wgsl */ `
${FRAME_STRUCT}
${CONSTANTS}
${OCTAHEDRAL}
${COLOR}
${NOISE}
${frameBinding(0, 0)}
${RECONSTRUCT}
// The full-resolution pixel a half-resolution one stands for this frame.
fn gatherPixel(half: vec2i, size: vec2i) -> vec2i {
  let step = i32(frame.counts.y % 4u);
  return min(half * 2 + vec2i(step & 1, step >> 1), size - 1);
}
`;

// A reservoir: one light path kept out of many, and how much light it stands
// for. Two rgba32uint textures: where its ray landed and which way that
// surface faces; the radiance it sends back, how many paths were weighed
// (count) and the weight of the one kept.
const RESERVOIR = /* wgsl */ `
struct Reservoir {
  point: vec3f,
  normal: vec3f,
  radiance: vec3f,
  count: f32,
  weight: f32,
}
fn unpackReservoir(a: vec4u, b: vec4u) -> Reservoir {
  let blue = unpack2x16float(b.y);
  return Reservoir(bitcast<vec3f>(a.xyz), octDecode(unpack2x16snorm(a.w)), vec3f(unpack2x16float(b.x), blue.x), blue.y, bitcast<f32>(b.z));
}
fn packPoint(r: Reservoir) -> vec4u {
  return vec4u(bitcast<vec3u>(r.point), pack2x16snorm(octEncode(r.normal)));
}
fn packLight(r: Reservoir) -> vec4u {
  return vec4u(pack2x16float(r.radiance.rg), pack2x16float(vec2f(r.radiance.b, r.count)), bitcast<u32>(r.weight), 0u);
}
// What a path is worth to a surface at p facing n: its brightness, by the
// cosine it arrives at.
fn worth(point: vec3f, radiance: vec3f, p: vec3f, n: vec3f) -> f32 {
  return luminance(radiance) * max(dot(n, normalize(point - p)), 0.0);
}
`;

const gather = {
  code: /* wgsl */ `
${shared}
${RESERVOIR}
@group(1) @binding(0) var normalTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var motionTex: texture_2d<f32>;
@group(1) @binding(3) var guideTex: texture_2d<f32>;
@group(1) @binding(4) var pointTex: texture_2d<u32>;
@group(1) @binding(5) var lightTex: texture_2d<u32>;
@group(1) @binding(6) var pointOut: texture_storage_2d<rgba32uint, write>;
@group(1) @binding(7) var lightOut: texture_storage_2d<rgba32uint, write>;
@group(1) @binding(8) var priorOut: texture_storage_2d<rgba16float, write>;
${TRACED_SCENE(2)}

@compute @workgroup_size(8, 8) fn cs_gather(@builtin(global_invocation_id) id: vec3u) {
  let outSize = vec2i(textureDimensions(priorOut));
  let here = vec2i(id.xy);
  if (here.x >= outSize.x || here.y >= outSize.y) {
    return;
  }
  let size = vec2i(textureDimensions(depthTex));
  let pixel = gatherPixel(here, size);
  let depth = textureLoad(depthTex, pixel, 0);
  if (depth <= 0.0) {
    textureStore(pointOut, here, vec4u(0u));
    textureStore(lightOut, here, vec4u(0u));
    textureStore(priorOut, here, vec4f(0.0, 0.0, 0.0, -1.0));
    return;
  }
  let world = worldFromDepth((vec2f(pixel) + 0.5) / vec2f(size), depth);
  let eye = frame.cameraPos.xyz - world;
  let distance = length(eye);
  let n = octDecode(textureLoad(normalTex, pixel, 0).xy);
  let probes = sampleIrradiance(world, n, eye / distance);
  textureStore(priorOut, here, vec4f(probes, distance));

  // This frame's own path.
  let r = random2(vec3u(id.xy, frame.counts.y * 5u + 3u));
  let dir = sampleCosine(n, r);
  let origin = world + n * max(0.008, distance * 0.0015);
  let hit = traceRay(origin, dir, 200.0);
  let body = capsuleDistance(origin, dir, select(200.0, hit.t, hit.found));
  var kept: Reservoir;
  if (body != NO_HIT) {
    // The visitor's own body: dark cloth, lit as the room around it is.
    kept.point = origin + dir * body;
    kept.normal = -dir;
    kept.radiance = hitIndirect(kept.point, -dir, -dir) * 0.12;
  } else if (hit.found) {
    let chance = random2(vec3u(id.yx, frame.counts.y * 5u + 4u)).x;
    kept.point = origin + dir * hit.t;
    kept.normal = triangleNormal(hit.triangle);
    if (dot(kept.normal, dir) > 0.0) {
      kept.normal = -kept.normal;
    }
    kept.radiance = shadeHit(hit, origin, dir, chance, 0.25);
  } else {
    kept.point = origin + dir * 400.0;
    kept.normal = -dir;
    kept.radiance = skyRadiance(dir, 0.2, 3.0);
  }
  // A bulb seen by one ray in ten thousand would still flash: held to a
  // multiple of what the probes say arrives here.
  let limit = ${BRIGHTEST}.0 * max(luminance(probes), 1e-3);
  kept.radiance = min(kept.radiance * min(1.0, limit / max(luminance(kept.radiance), 1e-6)), vec3f(60000.0));
  // Drawn with the cosine: its worth over its odds is its brightness x pi.
  var total = luminance(kept.radiance) * PI;
  kept.count = 1.0;

  // Last frame's path for this surface, against it.
  let uv = (vec2f(here) + 0.5) / vec2f(outSize);
  let before = vec2i(floor((uv - textureLoad(motionTex, pixel, 0).xy) * vec2f(outSize)));
  let chance = random2(vec3u(id.xy, frame.counts.y * 5u + 5u)).x;
  if (all(before >= vec2i(0)) && all(before < outSize)) {
    let guide = textureLoad(guideTex, before, 0);
    if (guide.x > 0.0 && abs(guide.x - distance) < 0.06 * distance + 0.03 && dot(octDecode(guide.yz), n) > 0.6) {
      let old = unpackReservoir(textureLoad(pointTex, before, 0), textureLoad(lightTex, before, 0));
      let count = min(old.count, max(1.0, ${REMEMBERED}.0 * frame.post.z));
      let w = worth(old.point, old.radiance, world, n) * old.weight * count;
      if (w > 0.0 && w < 1e9) {
        total += w;
        if (chance * total < w) {
          kept.point = old.point;
          kept.normal = old.normal;
          kept.radiance = old.radiance;
        }
      }
      kept.count += count;
    }
  }
  let value = worth(kept.point, kept.radiance, world, n);
  kept.weight = select(0.0, total / (kept.count * value), value > 1e-7);
  textureStore(pointOut, here, packPoint(kept));
  textureStore(lightOut, here, packLight(kept));
}
`,
  entryPoints: [{ stage: "compute", name: "cs_gather" }],
  bindings: [[0, 0], ...Array.from({ length: 9 }, (_, i) => [1, i]), ...TRACED_BINDINGS(2)],
};

const reuse = {
  code: /* wgsl */ `
${shared}
${RESERVOIR}
@group(1) @binding(0) var normalTex: texture_2d<f32>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
@group(1) @binding(2) var priorTex: texture_2d<f32>;
@group(1) @binding(3) var pointTex: texture_2d<u32>;
@group(1) @binding(4) var lightTex: texture_2d<u32>;
@group(1) @binding(5) var rawOut: texture_storage_2d<rgba16float, write>;
${TRACED_SCENE(2)}

@compute @workgroup_size(8, 8) fn cs_reuse(@builtin(global_invocation_id) id: vec3u) {
  let outSize = vec2i(textureDimensions(priorTex));
  let here = vec2i(id.xy);
  if (here.x >= outSize.x || here.y >= outSize.y) {
    return;
  }
  let size = vec2i(textureDimensions(depthTex));
  let pixel = gatherPixel(here, size);
  let distance = textureLoad(priorTex, here, 0).a;
  if (distance < 0.0) {
    textureStore(rawOut, here, vec4f(0.0, 0.0, 0.0, -1.0));
    return;
  }
  let world = worldFromDepth((vec2f(pixel) + 0.5) / vec2f(size), textureLoad(depthTex, pixel, 0));
  let n = octDecode(textureLoad(normalTex, pixel, 0).xy);
  let own = unpackReservoir(textureLoad(pointTex, here, 0), textureLoad(lightTex, here, 0));
  var kept = own;
  var total = worth(own.point, own.radiance, world, n) * own.weight * own.count;
  var borrowed = false;
  let turn = random2(vec3u(id.xy, frame.counts.y * 5u + 6u));
  let taps = select(${NEIGHBOURS.settled}u, ${NEIGHBOURS.young}u, own.count < 12.0);
  for (var i = 0u; i < taps; i += 1u) {
    // A disc that turns from pixel to pixel and frame to frame.
    let angle = (f32(i) * 0.381966 + turn.x) * TAU;
    let radius = ${REACH}.0 * sqrt((f32(i) + 0.3 + 0.7 * turn.y) / f32(taps)) + 1.0;
    let tap = here + vec2i(round(vec2f(cos(angle), sin(angle)) * radius));
    if (any(tap < vec2i(0)) || any(tap >= outSize)) {
      continue;
    }
    let far = textureLoad(priorTex, tap, 0).a;
    if (far < 0.0 || abs(far - distance) > 0.1 * distance) {
      continue;
    }
    let other = gatherPixel(tap, size);
    if (dot(octDecode(textureLoad(normalTex, other, 0).xy), n) < 0.85) {
      continue;
    }
    let lent = unpackReservoir(textureLoad(pointTex, tap, 0), textureLoad(lightTex, tap, 0));
    if (lent.count <= 0.0) {
      continue;
    }
    // The solid angle the path's end covers from here, over from there.
    let there = worldFromDepth((vec2f(other) + 0.5) / vec2f(size), textureLoad(depthTex, other, 0));
    let a = world - lent.point;
    let b = there - lent.point;
    let a2 = max(dot(a, a), 1e-6);
    let b2 = max(dot(b, b), 1e-6);
    let jacobian = max(dot(lent.normal, a), 0.0) / sqrt(a2) * b2 / max(max(dot(lent.normal, b), 0.0) / sqrt(b2) * a2, 1e-6);
    if (jacobian > 8.0 || jacobian < 0.125) {
      continue;
    }
    let w = worth(lent.point, lent.radiance, world, n) * jacobian * lent.weight * lent.count;
    kept.count += lent.count;
    if (!(w > 0.0 && w < 1e9)) {
      continue;
    }
    total += w;
    if (random2(vec3u(id.yx, frame.counts.y * 131u + i)).x * total < w) {
      kept.point = lent.point;
      kept.radiance = lent.radiance;
      borrowed = true;
    }
  }
  let value = worth(kept.point, kept.radiance, world, n);
  var light = vec3f(0.0);
  if (value > 1e-7) {
    // The mean radiance over the cosine, as sampleIrradiance's is.
    light = kept.radiance * (value / max(luminance(kept.radiance), 1e-9)) * (total / (kept.count * value)) * INV_PI;
    if (borrowed) {
      // A neighbour's path may be hidden from here: contact shadows live
      // on this ray.
      let toPoint = kept.point - world;
      let reach = length(toPoint);
      let offset = max(0.008, distance * 0.0015);
      if (reach > 0.05 && shadowRay(world + n * offset, toPoint / reach, reach * 0.98 - 0.02 - offset)) {
        light = vec3f(0.0);
      }
    }
  }
  textureStore(rawOut, here, vec4f(min(light, vec3f(60000.0)), distance));
}
`,
  entryPoints: [{ stage: "compute", name: "cs_reuse" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], ...TRACED_BINDINGS(2)],
};

const accumulate = {
  code: /* wgsl */ `
${shared}
@group(1) @binding(0) var normalTex: texture_2d<f32>;
@group(1) @binding(1) var motionTex: texture_2d<f32>;
@group(1) @binding(2) var rawTex: texture_2d<f32>;
@group(1) @binding(3) var priorTex: texture_2d<f32>;
@group(1) @binding(4) var historyTex: texture_2d<f32>;
@group(1) @binding(5) var guideTex: texture_2d<f32>;
@group(1) @binding(6) var historyOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(7) var guideOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(8) var filteredOut: texture_storage_2d<rgba16float, write>;

// history: mean radiance, rays counted. guide: distance from the eye, the
// normal (octahedral), the mean of the luminance squared.
@compute @workgroup_size(8, 8) fn cs_accumulate(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(rawTex));
  let here = vec2i(id.xy);
  if (here.x >= size.x || here.y >= size.y) {
    return;
  }
  let raw = textureLoad(rawTex, here, 0);
  if (raw.a < 0.0) {
    textureStore(historyOut, here, vec4f(0.0));
    textureStore(guideOut, here, vec4f(-1.0, 0.0, 0.0, 0.0));
    textureStore(filteredOut, here, vec4f(0.0));
    return;
  }
  let full = vec2i(textureDimensions(motionTex));
  let pixel = gatherPixel(here, full);
  let oct = textureLoad(normalTex, pixel, 0).xy;
  let n = octDecode(oct);
  // Reprojected from the cell's own centre, so a still camera reads its own
  // history back exactly whichever of the four pixels it took.
  let uv = (vec2f(here) + 0.5) / vec2f(size);
  let previous = (uv - textureLoad(motionTex, pixel, 0).xy) * vec2f(size) - 0.5;
  let base = vec2i(floor(previous + 0.001));
  let f = clamp(previous - vec2f(base), vec2f(0.0), vec2f(1.0));
  var sum = vec4f(0.0);
  var square = 0.0;
  var weight = 0.0;
  for (var i = 0; i < 4; i += 1) {
    let corner = vec2i(i & 1, i >> 1);
    let tap = base + corner;
    if (any(tap < vec2i(0)) || any(tap >= size)) {
      continue;
    }
    let guide = textureLoad(guideTex, tap, 0);
    if (guide.x <= 0.0 || abs(guide.x - raw.a) > 0.06 * raw.a + 0.03 || dot(octDecode(guide.yz), n) < 0.6) {
      continue;
    }
    let bilinear = mix(1.0 - f, f, vec2f(corner));
    let w = bilinear.x * bilinear.y;
    sum += textureLoad(historyTex, tap, 0) * w;
    square += guide.w * w;
    weight += w;
  }
  var mean = textureLoad(priorTex, here, 0).rgb;
  var rays = ${PRIOR}.0;
  let priorLuminance = luminance(mean);
  // The prior's spread is unknown: call it as wide as it is bright.
  var moment = 2.0 * priorLuminance * priorLuminance;
  if (weight > 0.05) {
    mean = sum.rgb / weight;
    moment = square / weight;
    rays = max(sum.a / weight, 1.0);
  }
  // counts.z: the camera has been still for a while.
  let most = select(${HISTORY.moving}.0, ${HISTORY.still}.0, frame.counts.z == 1u);
  // frame.post.z falls below 1 as the light changes: forget faster.
  rays = min(min(rays + 1.0, most), max(2.0, most * frame.post.z));
  let share = 1.0 / rays;
  // One bright path may only pull the mean so far; as rays add up it counts
  // for less, and more of it is let in.
  let limit = (2.0 + 0.8 * sqrt(rays)) * max(max(luminance(mean), priorLuminance), 1e-3);
  let fresh = raw.rgb * min(1.0, limit / max(luminance(raw.rgb), 1e-6));
  mean = mix(mean, fresh, share);
  let l = luminance(fresh);
  moment = mix(moment, l * l, share);
  let m = luminance(mean);
  let answers = max(rays / ${REMEMBERED}.0, 1.0);
  let variance = max(moment - m * m, m * m * ${LEAST_SPREAD ** 2}) / answers;
  textureStore(historyOut, here, vec4f(mean, rays));
  textureStore(guideOut, here, vec4f(raw.a, oct, min(moment, 65000.0)));
  textureStore(filteredOut, here, vec4f(mean, sqrt(variance)));
}
`,
  entryPoints: [{ stage: "compute", name: "cs_accumulate" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8]],
};

const filter = {
  code: /* wgsl */ `
${shared}
@group(1) @binding(0) var guideTex: texture_2d<f32>;
@group(1) @binding(1) var sourceTex: texture_2d<f32>;
@group(1) @binding(2) var filteredOut: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var<uniform> stride: vec4i;

// source: mean radiance and its standard error.
@compute @workgroup_size(8, 8) fn cs_filter(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(sourceTex));
  let here = vec2i(id.xy);
  if (here.x >= size.x || here.y >= size.y) {
    return;
  }
  let guide = textureLoad(guideTex, here, 0);
  var centre = textureLoad(sourceTex, here, 0);
  if (guide.x <= 0.0) {
    textureStore(filteredOut, here, centre);
    return;
  }
  let n = octDecode(guide.yz);
  // The error itself is noisy: take the neighbourhood's.
  var spread = 0.0;
  var spreadWeight = 0.0;
  var brightest = 0.0;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      let tap = clamp(here + vec2i(x, y), vec2i(0), size - 1);
      let w = f32((2 - abs(x)) * (2 - abs(y)));
      spread += textureLoad(sourceTex, tap, 0).a * w;
      spreadWeight += w;
      if (x != 0 || y != 0) {
        brightest = max(brightest, luminance(textureLoad(sourceTex, tap, 0).rgb));
      }
    }
  }
  // Before the first pass, a speck brighter than all its neighbours is
  // brought down to the brightest of them.
  if (stride.x == 1) {
    centre = vec4f(centre.rgb * min(1.0, brightest / max(luminance(centre.rgb), 1e-9)), centre.a);
  }
  let l = luminance(centre.rgb);
  let sigma = 4.0 * spread / spreadWeight + 0.004 * l + 1e-5;
  // How steeply this surface recedes across the screen.
  let gx = textureLoad(guideTex, clamp(here + vec2i(1, 0), vec2i(0), size - 1), 0).x - guide.x;
  let gy = textureLoad(guideTex, clamp(here + vec2i(0, 1), vec2i(0), size - 1), 0).x - guide.x;
  let slope = min(abs(gx) + abs(gy), 0.05 * guide.x);
  var sum = centre.rgb;
  // Neighbours share paths, so averaging them does not halve the error as
  // averaging strangers would: it is carried, not reduced.
  var error = centre.a;
  var weight = 1.0;
  for (var y = -1; y <= 1; y += 1) {
    for (var x = -1; x <= 1; x += 1) {
      if (x == 0 && y == 0) {
        continue;
      }
      let tap = here + vec2i(x, y) * stride.x;
      if (any(tap < vec2i(0)) || any(tap >= size)) {
        continue;
      }
      let g = textureLoad(guideTex, tap, 0);
      if (g.x <= 0.0) {
        continue;
      }
      let s = textureLoad(sourceTex, tap, 0);
      let reach = f32(stride.x) * length(vec2f(f32(x), f32(y)));
      let near = exp(-abs(g.x - guide.x) / (slope * reach + 0.006 * guide.x + 0.004));
      let facing = pow(max(dot(n, octDecode(g.yz)), 0.0), 24.0);
      let alike = exp(-abs(luminance(s.rgb) - l) / sigma);
      let kernel = select(0.44, 0.67, x == 0 || y == 0);
      let w = near * facing * alike * kernel;
      sum += s.rgb * w;
      error += s.a * w;
      weight += w;
    }
  }
  textureStore(filteredOut, here, vec4f(sum / weight, error / weight));
}
`,
  entryPoints: [{ stage: "compute", name: "cs_filter" }],
  bindings: [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3]],
};

module.exports = { programs: [gather, reuse, accumulate, filter], gather, reuse, accumulate, filter, FILTER_PASSES, HISTORY, PRIOR };
