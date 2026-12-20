// The view through the windows: the alpine panorama with its procedural
// moon, stars, ridge, shore lamps and water, ported from the studio's
// lakeside.js so the camera, the light probes and the reflection rays all
// see the same outdoors. Radiance is in nits: frame.sky = (day scale, night
// scale, lamp and moon gain, panorama yaw), frame.time.y = night.
//
// Needs `panorama` and `linearSampler` bound by the including program.

const SKY = /* wgsl */ `
fn skyHash(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn skyNoise(p: vec2f) -> f32 {
  var f = fract(p);
  let i = floor(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2f(1.0, 0.0)), f.x),
             mix(skyHash(i + vec2f(0.0, 1.0)), skyHash(i + vec2f(1.0, 1.0)), f.x), f.y);
}

// Where a world direction lands on the panoramic strip: the sky
// sphere is mirrored in x and turned by the panorama's yaw.
fn skyChart(ray: vec3f) -> vec2f {
  let yaw = frame.sky.w;
  let c = cos(yaw);
  let s = sin(yaw);
  let local = vec3f(c * ray.x - s * ray.z, ray.y, s * ray.x + c * ray.z);
  let u = fract(atan2(local.z, local.x) / TAU + 1.0);
  let v = 1.0 - acos(clamp(local.y, -1.0, 1.0)) / PI;
  return vec2f(u, v);
}

// footprint: the angle one sample covers, in radians (a pixel for the
// camera, wider for rough reflections and probes); level: panorama mip.
fn skyRadiance(direction: vec3f, footprint: f32, level: f32) -> vec3f {
  let ray = normalize(direction);
  let chart = skyChart(ray);
  let night = frame.time.y;
  let time = frame.time.x;
  let lampGain = frame.sky.z;
  let arc = chart.x * TAU;
  let height = ray.y;
  let haze = exp(-abs(height) * 6.0);
  var ripple = 0.0;
  if (height < 0.0) {
    ripple = skyNoise(vec2f(arc * 125.0, height * 455.0 + time * 0.4)) - 0.5;
    ripple += 0.44 * (skyNoise(vec2f(arc * 243.0 + time * 0.17, height * 709.0)) - 0.5);
  }
  let shore = arc + ripple * 0.024;
  // The same 67.5 degree strip and land mask as the WebGL lake.
  let elevation = abs(chart.y - 0.5) + ripple * 0.015;
  let uv = vec2f(fract(shore/TAU), clamp(elevation*(8.0/3.0), 0.001, 0.999));
  let horizon = textureSampleLevel(panorama, linearSampler, uv, level);
  let photo = horizon.rgb;
  let value = dot(photo, vec3f(0.2126, 0.7152, 0.0722));
  // Account for angular coverage when a low-resolution probe sees the sun.
  let skyRay = normalize(vec3f(ray.x, abs(height), ray.z));
  let sunAngle = length(skyRay - frame.sunDir.xyz);
  let radius = frame.sunDir.w;
  let blur = max(0.0001, footprint * 0.5);
  let coverage = min(1.0, radius / blur);
  let solarDisc = (1.0 - smoothstep(radius-blur, radius+blur, sunAngle)) * coverage * coverage;
  var day = photo + vec3f(1.0, 0.58, 0.22) * (0.31*exp(-sunAngle*7.0) + 1.6*exp(-sunAngle*45.0));
  day += vec3f(1.0, 0.78, 0.45) * 12.0 * solarDisc;
  var sky = mix(vec3f(0.006, 0.014, 0.058), vec3f(0.147, 0.219, 0.49), haze);
  sky *= 0.42 + 0.7 * value;
  let cell = vec2f(arc, height) * vec2f(115.0, 115.0);
  let index = floor(cell);
  let size = max(0.055, footprint * 115.0 * 0.46);
  let star = length(fract(cell) - 0.5);
  sky += smoothstep(0.91, 1.0, skyHash(index)) * (1.0 - smoothstep(0.0, size, star))
       * smoothstep(0.06, 0.23, height) * min(1.0, 0.15 / size);
  let moon = normalize(vec3f(-0.234, 0.118, -1.0));
  let separation = length(ray - moon);
  sky += vec3f(0.38, 0.56, 0.85) * exp(-separation * 21.0);
  let disc = 1.0 - smoothstep(0.017, 0.0195 + footprint, separation);
  sky += disc * vec3f(3.2, 3.55, 3.9) * lampGain;

  let land = clamp((1.0-horizon.a)*2.0, 0.0, 1.0);
  sky = mix(sky, vec3f(0.004,0.009,0.025)+vec3f(0.085,0.145,0.29)*value, land);
  let house = floor(shore * 175.0);
  let bulb = skyHash(vec2f(house, 51.0));
  let dx = (fract(shore * 175.0) - 0.5) / 175.0;
  let dy = abs(height) - 0.007 - bulb * 0.004;
  let lamps = smoothstep(0.62, 0.98, bulb) * exp(-abs(dx) * 1070.0 - abs(dy) * select(780.0, 68.0, height < 0.0));
  if (height < 0.0) {
    let lightPath = abs(ray.x - moon.x + ripple * 0.13);
    let silver = exp(-lightPath * 38.0) * smoothstep(-0.03, 0.64, ripple);
    let fresnel = 0.0204 + 0.9796 * pow(max(0.0, 1.0 + height), 5.0);
    sky = mix(vec3f(0.008, 0.022, 0.048), sky, fresnel) + vec3f(0.23, 0.38, 0.62) * silver;
    day = mix(vec3f(0.023, 0.067, 0.083), day, fresnel);
  }
  sky += lamps * vec3f(2.3, 1.12, 0.41) * lampGain;
  return mix(day * frame.sky.x, sky * frame.sky.y, night);
}
`;

module.exports = { SKY };
