// The probe volume as the lighting reads it: the grid uniform, and the
// irradiance a surface receives from the eight probes around it (trilinear,
// weighted by facing and by each probe's distance map, a Chebyshev test, so
// light does not leak through walls). Shared by shaders/probes.js (the
// further bounces) and shaders/lighting.js.

// gi: the grid and this update. Probe state: offset.xyz from the lattice
// point, w = 0 not yet traced, 1 active, 2 inside geometry (off).
const PROBE_STRUCTS = /* wgsl */ `
struct GiGrid {
  origin: vec4f,
  spacing: vec4f,
  counts: vec4u,
  atlas: vec4u,
  rotation: mat4x4f,
  update: vec4u,
  params: vec4f,
  sizes: vec4f,
}
`;
// origin.w: longest ray; spacing.w: normal bias (in probe spacings);
// atlas: x tiles per row, y irradiance interior, z distance interior,
// w rays per probe; update: x first probe, y probes this update, z capsule
// count, w where the distance half of the scratch buffer starts; params:
// x hysteresis, y change that hastens it, z distance sharpness, w energy
// kept per bounce; sizes: irradiance and distance atlas sizes in texels.

// Needs gi, probeStates, irradianceAtlas, distanceAtlas and linearSampler.
const PROBE_SAMPLING = /* wgsl */ `
fn probeCoordOf(index: u32) -> vec3u {
  let nx = gi.counts.x;
  let nz = gi.counts.z;
  return vec3u(index % nx, index / (nx * nz), (index / nx) % nz);
}

fn probeIndexOf(c: vec3u) -> u32 {
  return c.x + gi.counts.x * (c.z + gi.counts.z * c.y);
}

fn probeGridPosition(c: vec3u) -> vec3f {
  return gi.origin.xyz + vec3f(c) * gi.spacing.xyz;
}

fn probeWorldPosition(index: u32) -> vec3f {
  return probeGridPosition(probeCoordOf(index)) + probeStates[index].xyz;
}

fn probeAtlasUv(index: u32, dir: vec3f, interior: u32, size: vec2f) -> vec2f {
  let tile = interior + 2u;
  let perRow = gi.atlas.x;
  let corner = vec2f(f32((index % perRow) * tile), f32((index / perRow) * tile));
  let oct = octEncode(dir) * 0.5 + 0.5;
  return (corner + 1.0 + oct * f32(interior)) / size;
}

// Diffuse light arriving at p on a surface facing n, seen from v (unit,
// towards the viewer), as the cosine-weighted mean radiance (so a surface
// of albedo a sends back a x this).
fn sampleIrradiance(p: vec3f, n: vec3f, v: vec3f) -> vec3f {
  let minSpacing = min(gi.spacing.x, min(gi.spacing.y, gi.spacing.z));
  let biased = p + (n * 0.2 + v * 0.8) * (0.75 * minSpacing * gi.spacing.w);
  let cell = (biased - gi.origin.xyz) / gi.spacing.xyz;
  let last = vec3f(gi.counts.xyz) - 2.0;
  let base = vec3u(clamp(floor(cell), vec3f(0.0), last));
  let alpha = clamp(cell - vec3f(base), vec3f(0.0), vec3f(1.0));
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var c = 0u; c < 8u; c += 1u) {
    let corner = vec3u(c & 1u, (c >> 1u) & 1u, (c >> 2u) & 1u);
    let coord = base + corner;
    let index = probeIndexOf(coord);
    let state = probeStates[index];
    if (state.w != 1.0) {
      continue;
    }
    let probe = probeGridPosition(coord) + state.xyz;
    let trilinear = mix(1.0 - alpha, alpha, vec3f(corner));
    let toProbe = normalize(probe - p);
    let wrap = (dot(toProbe, n) + 1.0) * 0.5;
    var weight = wrap * wrap + 0.2;
    let fromProbe = biased - probe;
    let r = length(fromProbe);
    let moments = textureSampleLevel(distanceAtlas, linearSampler, probeAtlasUv(index, fromProbe / max(r, 1e-4), gi.atlas.z, gi.sizes.zw), 0.0).xy;
    if (r > moments.x) {
      let variance = abs(moments.x * moments.x - moments.y);
      let d = r - moments.x;
      let chebyshev = variance / (variance + d * d);
      weight *= max(chebyshev * chebyshev * chebyshev, 0.0);
    }
    weight = max(weight, 1e-6);
    if (weight < 0.2) {
      weight *= weight * weight / 0.04;
    }
    weight *= trilinear.x * trilinear.y * trilinear.z;
    let e = textureSampleLevel(irradianceAtlas, linearSampler, probeAtlasUv(index, n, gi.atlas.y, gi.sizes.xy), 0.0).rgb;
    sum += e * weight;
    total += weight;
  }
  return select(vec3f(0.0), sum / total, total > 0.0);
}
`;

module.exports = { PROBE_STRUCTS, PROBE_SAMPLING };
