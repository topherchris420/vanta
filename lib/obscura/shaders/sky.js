// The view through the windows: the lakeshore panorama with its procedural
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

// Where a world direction lands on the equirectangular photograph: the sky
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
  let photo = textureSampleLevel(panorama, linearSampler, chart, level).rgb;
  let night = frame.time.y;
  let time = frame.time.x;
  let lampGain = frame.sky.z;
  let arc = chart.x * TAU;
  let height = ray.y;
  let haze = exp(-abs(height) * 6.0);
  let value = dot(photo, vec3f(0.2126, 0.7152, 0.0722));
  let cloud = smoothstep(0.06, 0.24, height);
  var day = photo * mix(vec3f(1.65, 0.99, 0.62), vec3f(0.68, 0.96, 1.32), cloud);
  day += vec3f(0.38, 0.115, 0.024) * exp(-abs(height - 0.072) * 12.0);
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

  var ripple = 0.0;
  if (height < 0.0) {
    ripple = skyNoise(vec2f(arc * 125.0, height * 455.0 + time * 0.8)) - 0.5;
    ripple += 0.44 * (skyNoise(vec2f(arc * 243.0 + time * 0.34, height * 709.0)) - 0.5);
  }
  let shore = arc + ripple * 0.024;
  let ridge = 0.025 + 0.045 * skyNoise(vec2f(arc * 8.0, 7.0))
            + 0.022 * skyNoise(vec2f(arc * 26.0, 19.0)) + 0.007 * skyNoise(vec2f(arc * 100.0, 3.0));
  let land = 1.0 - smoothstep(ridge - 0.003, ridge + 0.002, height);
  sky = mix(sky, vec3f(0.009, 0.018, 0.053) + vec3f(0.013, 0.027, 0.045) * value, land);
  let bank = 0.013 + 0.021 * skyNoise(vec2f(arc * 13.0, 1.0)) + 0.005 * skyNoise(vec2f(arc * 236.0, 6.0));
  sky = mix(sky, vec3f(0.005, 0.009, 0.023), 1.0 - smoothstep(bank - 0.002, bank + 0.002, height));

  let house = floor(shore * 175.0);
  let bulb = skyHash(vec2f(house, 51.0));
  let dx = (fract(shore * 175.0) - 0.5) / 175.0;
  let dy = abs(height) - 0.007 - bulb * 0.004;
  let lamps = smoothstep(0.62, 0.98, bulb) * exp(-abs(dx) * 1070.0 - abs(dy) * select(780.0, 68.0, height < 0.0));
  if (height < 0.0) {
    let lightPath = abs(ray.x - moon.x + ripple * 0.13);
    let silver = exp(-lightPath * 38.0) * smoothstep(-0.03, 0.64, ripple);
    sky = vec3f(0.018, 0.043, 0.096) * (0.75 + ripple * 0.7 + haze * 0.5) + vec3f(0.23, 0.38, 0.62) * silver;
    day = mix(vec3f(0.036, 0.126, 0.168), vec3f(0.56, 0.37, 0.22), haze) * (0.79 + ripple * 0.44);
  }
  sky += lamps * vec3f(2.3, 1.12, 0.41) * lampGain;
  return mix(day * frame.sky.x, sky * frame.sky.y, night);
}
`;

module.exports = { SKY };
