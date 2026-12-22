// GLSL for the plate. Grains are moved on the GPU with transform feedback,
// which is core WebGL2, so phones without float render targets run it too.

const { GOLDEN_ANGLE, IRIS, PLACES, PUPIL, PUPIL_PLACES, SCALES } = require("./iris");

const f = (value) => value.toFixed(7);

// The iris (iris.js). Every grain has a scale to go to and a place on it,
// both read off its number by Fibonacci hashing: multiply by 2^32 over phi
// and keep the high bits, which spreads any run of numbers evenly.
const EYE = `
uniform float uEye;
const float SPACING = ${f(IRIS * Math.sqrt(Math.PI / PLACES))};
const float PUPIL = ${f(PUPIL)};

float share(uint id, uint salt) {
  return float((((id ^ salt) * 2654435769u) ^ (id >> 7)) * 2654435769u >> 8) / 16777216.0;
}
// xy: where the grain rests. zw: how far along its scale it lies (-1 at the
// root, 1 at the tip) and how far across.
vec4 perch(uint id) {
  float place = ${f(PUPIL_PLACES)} + floor(float(id * 2654435769u >> 8) / 16777216.0 * ${f(SCALES)}) + 0.5;
  float a = mod(place * ${f(GOLDEN_ANGLE)}, 6.2831853);
  vec2 out_ = vec2(cos(a), sin(a));
  float along = share(id, 77u) * 2.0 - 1.0;
  // More of the grains lie toward a scale's edge, which draws its outline.
  float across = share(id, 40503u) * 2.0 - 1.0;
  across = sign(across) * pow(abs(across), 0.55);
  float half_ = (1.0 - along * along) * (0.62 - 0.22 * along);
  vec2 at = out_ * ${f(IRIS)} * sqrt(place / ${f(PLACES)});
  return vec4(at + (out_ * along * 0.78 + vec2(-out_.y, out_.x) * across * half_) * SPACING, along, across);
}
`;

const FIELD = `
uniform highp sampler2D uModes;
uniform float uLevel[5];
uniform float uPhase[5];
uniform float uHarmonic[5];

// Height of the plate at p and its slope, from the five modes that sound.
vec3 field(vec2 p) {
  float r = max(length(p), 1e-4);
  float a = atan(p.y, p.x);
  float at = clamp(r, 0.0, 1.0) * 255.0;
  int lo = int(floor(at));
  int hi = min(lo + 1, 255);
  float f = at - float(lo);
  float height = 0.0, dr = 0.0, da = 0.0;
  for (int i = 0; i < 5; i++) {
    float level = uLevel[i];
    if (level < 0.001) continue;
    vec2 mode = mix(texelFetch(uModes, ivec2(lo, i), 0).xy, texelFetch(uModes, ivec2(hi, i), 0).xy, f);
    float t = uHarmonic[i] * (a - uPhase[i]);
    float c = cos(t);
    height += level * mode.x * c;
    dr += level * mode.y * c;
    da -= level * mode.x * uHarmonic[i] * sin(t);
  }
  vec2 out_ = p / r;
  return vec3(height, dr * out_ + (da / r) * vec2(-out_.y, out_.x));
}
`;

// Sand on a ringing plate is thrown about where the plate moves and comes to
// rest where it does not. Each grain settles at its own small height, which is
// what gives the lines the soft edge of real sand.
const SIMULATE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aState;
layout(location = 1) in vec2 aSeed;
out vec4 vState;
uniform float uDt;
uniform float uClock;
uniform float uKick;
uniform vec4 uFinger;
${FIELD}
${EYE}
vec2 scatter(float n) {
  vec3 p = fract(vec3(n * 0.1031, n * 0.1030 + uClock, aSeed.y * 7.31 + uClock * 1.7));
  p += dot(p, p.yzx + 33.33);
  return fract(vec2((p.x + p.y) * p.z, (p.x + p.z) * p.y)) * 2.0 - 1.0;
}
void main() {
  vec2 p = aState.xy;
  vec2 v = aState.zw;
  vec3 w = field(p);
  float off = w.x - aSeed.x;
  float steep = dot(w.yz, w.yz);
  vec2 home = -off * w.yz / (steep + 1.6) * (3.2 + 2.6 * aSeed.y);
  float speed = length(home);
  home *= min(1.0, 0.85 / max(speed, 1e-4));
  vec2 shake = scatter(float(gl_VertexID));
  home += shake * min(abs(off), 0.5) * 0.55;
  // Loose dust has no line to go home to; it lies where it was dropped.
  float loose = step(0.11, abs(aSeed.x));
  home *= 1.0 - loose;
  // The eye: each grain turns in toward its scale, and none stays in the pupil.
  vec2 left = perch(uint(gl_VertexID)).xy - p;
  float way = length(left);
  vec2 inward = left * 5.0 + vec2(-left.y, left.x) * 1.6 * smoothstep(0.05, 0.6, way);
  inward *= min(1.0, 1.5 / max(length(inward), 1e-4));
  vec2 clear = p / max(length(p), 1e-3) * (1.0 - smoothstep(PUPIL * 0.86, PUPIL, length(p))) * 0.5;
  home = mix(home, mix(inward, clear, loose), uEye);
  home += shake * uKick * (0.35 + 1.5 * abs(w.x));

  vec2 away = p - uFinger.xy;
  float near = exp(-dot(away, away) / 0.011);
  home += near * uFinger.z * (normalize(away + 1e-4) + shake * 0.5) * 1.5;

  float r = length(p);
  home -= p / max(r, 1e-4) * smoothstep(0.965, 1.02, r) * 2.0;
  v = mix(v, home, 1.0 - exp(-9.0 * uDt));
  p += v * uDt;
  vState = vec4(p, v);
}`;

const SIMULATE_FRAGMENT = `#version 300 es
precision lowp float;
out vec4 color;
void main() { color = vec4(0.0); }`;

const STAGE = `
uniform vec2 uView;
uniform vec2 uCentre;
uniform float uRadius;
uniform float uTilt;
uniform float uTurn;
uniform vec3 uLamp[5];
uniform vec3 uEnamel[5];
uniform float uLit[5];
const float DISTANCE = 3.4;
const float RELIEF = 0.085;
// The light that descends into the eye: its colour, how high above the plate
// it is seen from, and how wide it is on the way down.
const vec3 DESCENT = vec3(1.0, 0.80, 0.50);
const float BEAM = 1.05;
float beamWidth(float height) { return PUPIL * mix(0.42, 1.10, height); }

// The rim is clamped, so the plate lies flat where it is held.
float lift(vec2 p, float height) {
  float r2 = dot(p, p);
  return height * RELIEF * (1.0 - r2 * r2 * r2);
}
vec2 turned(vec2 p) {
  float c = cos(uTurn), s = sin(uTurn);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
vec3 eye(vec3 p) {
  float c = cos(uTilt), s = sin(uTilt);
  return vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s);
}
vec4 place(vec3 seen) {
  float w = (DISTANCE - seen.z) / DISTANCE;
  vec2 at = uCentre * w + seen.xy * uRadius;
  return vec4(at / uView, -seen.z * 0.1, w);
}
vec3 lamplight(vec3 p, vec3 n, vec3 facet, float gloss) {
  vec3 look = normalize(vec3(0.0, -sin(uTilt), cos(uTilt)) * DISTANCE - p);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec3 l = uLamp[i] - p;
    float d2 = dot(l, l);
    l /= sqrt(d2);
    float body = 0.12 + 0.88 * max(dot(n, l), 0.0);
    float glint = pow(max(dot(facet, normalize(l + look)), 0.0), 48.0) * gloss;
    sum += uEnamel[i] * uLit[i] * (body + glint) / (0.10 + d2 * d2 * 2.6 + d2 * 0.9);
  }
  return sum;
}
`;

const GRAIN_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aState;
layout(location = 1) in vec2 aSeed;
uniform float uGrain;
uniform float uAperture;
uniform float uHop;
uniform float uGain;
uniform float uClock;
out vec3 vColor;
out float vSoft;
${FIELD}
${EYE}
${STAGE}
void main() {
  vec3 w = field(aState.xy);
  float hop = uHop * aSeed.y * aSeed.y * (0.25 + abs(w.x));
  // Under the eye the wave is only a breath; the scales stand up on their own,
  // each tip over the root of the next.
  float swell = 1.0 - 0.62 * uEye;
  vec4 seat = perch(uint(gl_VertexID));
  float seated = uEye * (1.0 - step(0.11, abs(aSeed.x))) * (1.0 - smoothstep(0.01, 0.05, distance(seat.xy, aState.xy)));
  float ridge = 1.0 - seat.w * seat.w;
  float rise = seated * (0.35 + 0.65 * seat.z) * ridge * 0.055;
  vec3 p = vec3(turned(aState.xy), lift(aState.xy, w.x * swell) + hop * 0.55 + rise);
  vec2 out_ = normalize(aState.xy + 1e-5);
  vec2 lean = w.yz * RELIEF * swell + seated * (out_ * 0.42 * ridge - vec2(-out_.y, out_.x) * seat.w * 0.95);
  vec3 n = normalize(vec3(-turned(lean), 1.0));
  float id = float(gl_VertexID);
  vec3 facet = normalize(n + 0.75 * (fract(sin(vec3(id, id + 0.5, id + 0.25) * 0.7315) * 43758.5453) * 2.0 - 1.0));
  vec3 seen = eye(p);
  gl_Position = place(seen);
  float near = DISTANCE / (DISTANCE - seen.z);
  float sharp = uGrain * near * (0.65 + 0.8 * aSeed.y);
  float blur = abs(seen.z) * uAperture * near;
  float size = max(sharp + blur, 1.0);
  gl_PointSize = size;
  vSoft = clamp(blur / size, 0.0, 1.0);
  float spread = (sharp * sharp) / (size * size);
  vec3 light = lamplight(p, n, facet, 5.0);
  // What comes down through the pupil lights the scales round it from within.
  float inside = length(aState.xy);
  vec3 toLight = normalize(vec3(-p.xy, 0.34));
  light += DESCENT * uEye * (0.10 + 0.9 * max(dot(n, toLight), 0.0)) * 0.42 / (0.05 + inside * inside * 2.2);
  // One grain in 233 hangs in that light and drifts down it.
  if (seated > 0.0 && gl_VertexID % 233 == 0) {
    float fall = fract(aSeed.y - uClock * (0.021 + 0.03 * share(uint(gl_VertexID), 9u)));
    float swing = 6.2831853 * share(uint(gl_VertexID), 3u) + fall * 5.0;
    float reach = beamWidth(fall) * 0.85 * sqrt(share(uint(gl_VertexID), 5u));
    vec3 seenHigh = eye(vec3(vec2(cos(swing), sin(swing)) * reach, fall * BEAM));
    gl_Position = place(seenHigh);
    gl_PointSize = max(uGrain * (0.75 + 0.6 * aSeed.y), 1.0);
    vSoft = 0.6;
    light = DESCENT * uEye * 11.0 * (1.0 - fall) * (1.0 - fall) * smoothstep(0.0, 0.04, fall);
    spread = 1.0;
  }
  vColor = light * uGain * spread * (0.6 + 0.8 * aSeed.y);
}`;

const GRAIN_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vColor;
in float vSoft;
out vec4 color;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float edge = mix(1.35 * (1.0 - r * r), 0.9 + 0.35 * r, vSoft);
  color = vec4(vColor * edge, 1.0);
}`;

// The plate under the sand: black lacquer that only shows where a lamp finds a
// slope to catch.
const PLATE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPoint;
out vec2 vPoint;
${FIELD}
${EYE}
${STAGE}
void main() {
  vPoint = aPoint;
  vec3 w = field(aPoint);
  gl_Position = place(eye(vec3(turned(aPoint), lift(aPoint, w.x * (1.0 - 0.62 * uEye)) - 0.012)));
}`;

const PLATE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vPoint;
uniform float uGain;
out vec4 color;
${FIELD}
${EYE}
${STAGE}
void main() {
  float r = length(vPoint);
  vec3 w = field(vPoint) * (1.0 - 0.62 * uEye);
  vec3 n = normalize(vec3(-turned(w.yz) * RELIEF * 1.6, 1.0));
  vec3 p = vec3(turned(vPoint), lift(vPoint, w.x));
  vec3 lit = lamplight(p, n, n, 0.35);
  float rim = smoothstep(0.985, 0.996, r) * (1.0 - smoothstep(0.998, 1.004, r));
  float slope = clamp(length(w.yz) * 0.10, 0.0, 1.0);
  // Where the light lands: a bright point at the bottom of the pupil.
  float landed = uEye * (0.011 / (0.006 + r * r * 14.0) - 0.0062) * (1.0 - smoothstep(PUPIL * 0.80, PUPIL, r));
  color = vec4(lit * (0.0025 + 0.0035 * slope * slope + 0.13 * rim) * smoothstep(1.006, 1.0, r) * uGain + DESCENT * max(landed, 0.0), 1.0);
}`;

// The light itself, seen in the dust on its way down: a sheet turned to face
// the reader, soft at its sides, gone by the height it is seen from. Looked at
// from straight above it has no length, and only the pupil shows it.
const BEAM_VERTEX = `#version 300 es
precision highp float;
out vec2 vAt;
${EYE}
${STAGE}
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1) * 2.0 - 1.0, float(gl_VertexID >> 1));
  vAt = corner;
  gl_Position = place(eye(vec3(corner.x * beamWidth(corner.y) * 1.25, 0.0, corner.y * BEAM)));
}`;

const BEAM_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 color;
${EYE}
${STAGE}
void main() {
  float side = exp(-vAt.x * vAt.x * 3.6) - 0.027;
  float high = 1.0 - vAt.y;
  float strength = max(side, 0.0) * high * high * (0.45 + 0.55 * high) * sin(uTilt);
  color = vec4(DESCENT * strength * uEye * 0.15, 1.0);
}`;

const SCREEN_VERTEX = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const BLUR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uStep;
out vec4 color;
void main() {
  vec3 c = texture(uImage, vUv).rgb * 0.2270270;
  c += (texture(uImage, vUv + uStep * 1.3846154).rgb + texture(uImage, vUv - uStep * 1.3846154).rgb) * 0.3162162;
  c += (texture(uImage, vUv + uStep * 3.2307692).rgb + texture(uImage, vUv - uStep * 3.2307692).rgb) * 0.0702703;
  color = vec4(c, 1.0);
}`;

const FINISH_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uImage;
uniform sampler2D uNear;
uniform sampler2D uWide;
uniform float uClock;
uniform float uFade;
out vec4 color;
void main() {
  vec3 c = texture(uImage, vUv).rgb + texture(uNear, vUv).rgb * 0.30 + texture(uWide, vUv).rgb * 0.13;
  c *= uFade;
  // Roll the highlights off toward the lamp's own colour, not toward white.
  float peak = max(c.r, max(c.g, c.b));
  vec3 mapped = c * (1.0 + peak * 0.08) / (1.0 + peak);
  mapped = mix(mapped, vec3(dot(mapped, vec3(0.3, 0.55, 0.15))), smoothstep(2.0, 9.0, peak) * 0.55);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uClock) * 43758.5453) - 0.5;
  color = vec4(mapped + dither / 255.0, 1.0);
}`;

module.exports = {
  BEAM_FRAGMENT, BEAM_VERTEX, BLUR_FRAGMENT, FINISH_FRAGMENT, GRAIN_FRAGMENT, GRAIN_VERTEX, PLATE_FRAGMENT,
  PLATE_VERTEX, SCREEN_VERTEX, SIMULATE_FRAGMENT, SIMULATE_VERTEX,
};
