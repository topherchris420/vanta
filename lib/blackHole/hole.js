// The black hole as a camera would see it.
//
// Every pixel sends one ray backwards into the scene and lets geodesic.js bend
// it. A ray that falls in finds the horizon. One that crosses the disk collects
// the light of the gas there (gas.js), shifted by how fast that gas moves and
// how deep it sits. One that gets away finds the stars, displaced. The arch, the
// underside and the photon ring are the same disk met a second and third time.
//
// What is physics here: the paths, the shadow, the orbits' speeds, the Doppler
// and gravitational shift, the black-body colours. What is not: the disk is
// thousands of times cooler than a real one, so that its light can be seen, and
// its pattern turns slowly, so that it can be watched.
import {
  BackSide,
  ClampToEdgeWrapping,
  CustomBlending,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import disk from "./disk.json";
import geodesic from "./geodesic";
import optics from "../bells/optics";

const { GEODESIC_GLSL } = geodesic;

const COOLEST = 1200;
const HOTTEST = 16000;
const COLOURS = 128;

// Black-body colour against temperature, evenly spaced in the logarithm.
const createColours = () => {
  const data = new Uint16Array(COLOURS * 4);
  for (let i = 0; i < COLOURS; i += 1) {
    const kelvin = COOLEST * (HOTTEST / COOLEST) ** (i / (COLOURS - 1));
    const rgb = optics.blackBody(kelvin);
    rgb.forEach((channel, c) => { data[i * 4 + c] = DataUtils.toHalfFloat(channel); });
    data[i * 4 + 3] = DataUtils.toHalfFloat(1);
  }
  const texture = new DataTexture(data, COLOURS, 1, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
};

const f = (value) => Number(value).toFixed(6);

// Narkowicz's fit to the ACES film curve, and the screen's own encoding.
export const FILM_GLSL = /* glsl */ `
  vec3 film(vec3 x) {
    x = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    return mix(x * 12.92, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, x));
  }
`;

const vertexShader = /* glsl */ `
  uniform vec3 uEye;
  varying vec3 vRay;
  varying vec2 vClipRay;
  varying vec2 vClipEye;
  void main() {
    vRay = position - uEye;
    mat4 toClip = projectionMatrix * modelViewMatrix;
    // Depth along the pixel's own line of sight is linear in these.
    vClipRay = (toClip * vec4(vRay, 0.0)).zw;
    vClipEye = (toClip * vec4(uEye, 1.0)).zw;
    gl_Position = toClip * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  const float PI = 3.141592653589793;
  const float INNER = ${f(disk.innerRadius)};
  const float OUTER = ${f(disk.outerRadius)};
  const float EXTENT = ${f(disk.gasExtent)};
  const float ORBIT_RATE = ${f(disk.orbitRate)};
  // Past here a ray can no longer meet the disk.
  const float CLEAR = OUTER * 1.12;
  const float SKIM_END = 1.4;
  const float DISK_START = INNER * 0.94;
  const float HEIGHT_CUTOFF = 2.6;
  const float BASE_THICKNESS = 0.010;
  const float THICKNESS_SLOPE = 0.012;

  uniform vec3 uEye;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uIngest;
  uniform float uTracks;
  uniform float uExposure;
  uniform float uBrightness;
  uniform float uLinearOutput;
  uniform float uGasReady;
  uniform float uGasAge;
  uniform sampler2D uGas;
  uniform sampler2D uColours;
  uniform vec3 uMint;
  uniform vec3 uPaper;
  varying vec3 vRay;
  varying vec2 vClipRay;
  varying vec2 vClipEye;

  ${GEODESIC_GLSL}

  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  // Smooth noise that closes on itself after \`turns\` cells of x.
  float eddy(vec2 p, float turns) {
    vec2 i = floor(p);
    vec2 t = fract(p);
    t = t * t * (3.0 - 2.0 * t);
    float x0 = mod(i.x, turns);
    float x1 = mod(i.x + 1.0, turns);
    return mix(mix(hash21(vec2(x0, i.y)), hash21(vec2(x1, i.y)), t.x),
               mix(hash21(vec2(x0, i.y + 1.0)), hash21(vec2(x1, i.y + 1.0)), t.x), t.y);
  }

  vec3 colourOf(float kelvin) {
    float at = log(kelvin / ${f(COOLEST)}) / ${f(Math.log(HOTTEST / COOLEST))};
    return texture2D(uColours, vec2((clamp(at, 0.0, 1.0) * ${f(COLOURS - 1)} + 0.5) / ${f(COLOURS)}, 0.5)).rgb;
  }

  // Turbulence in the disk, sheared by the orbits. The shear would wind it up
  // without end, so two copies take turns: each fades out before it is wound
  // too tight, and starts again unwound.
  float weather(float r, float angle, float fine, float rate) {
    const float PERIOD = 15.0;
    float depth = log(r);
    float sum = 0.0;
    for (int i = 0; i < 2; i++) {
      float clock = uTime / PERIOD + 0.5 * float(i);
      float age = fract(clock);
      float turn = (angle - rate * (age + 0.35) * PERIOD) / (2.0 * PI);
      float seed = floor(clock) * 7.0 + float(i) * 3.0;
      float push = eddy(vec2(turn * 7.0, depth * 6.0 + seed), 7.0);
      // Once the footprint filters out both fine octaves their mix
      // weights are zero, so the two extra eddies cannot contribute.
      float small = 0.5, tiny = 0.5;
      if (fine > 0.0) {
        small = eddy(vec2(turn * 43.0, depth * 46.0 + 3.0 * push + seed * 2.3), 43.0);
        tiny = eddy(vec2(turn * 97.0, depth * 130.0 + 5.0 * push + seed * 3.1), 97.0);
      }
      float value = 0.40 * push
        + 0.32 * eddy(vec2(turn * 17.0 + 1.7 * push, depth * 17.0 + seed * 1.7), 17.0)
        + 0.18 * mix(0.5, small, fine)
        + 0.10 * mix(0.5, tiny, fine * fine);
      sum += value * (1.0 - abs(2.0 * age - 1.0));
    }
    return sum;
  }

  // What Effekseer has put at this place: glow, extra heat, cold dust. A pixel
  // covers an ellipse of the disk, long towards the hole and narrow across.
  vec3 gasAt(vec3 p, float r, float angle, float along, float across) {
    float rate = ORBIT_RATE / pow(r, 1.5);
    float broad = weather(r, angle, 1.0 - smoothstep(0.004, 0.03, along / r), rate);
    float swell = smoothstep(0.26, 0.74, broad);
    vec3 drawn = vec3(0.7 * swell, 0.0, 0.5 * (1.0 - swell));
    if (uGasReady > 0.0) {
      // The picture is a moment old. Since then this gas has moved on along
      // its orbit, so look back to where it was.
      float moved = rate * uGasAge;
      vec2 turn = vec2(cos(moved), sin(moved));
      vec2 then = vec2(p.x * turn.x + p.z * turn.y, p.z * turn.x - p.x * turn.y) / (2.0 * EXTENT);
      vec2 inward = then / r;
      vec3 gas = max(textureGrad(uGas, then + 0.5,
        inward * along, vec2(-inward.y, inward.x) * across).rgb, 0.0);
      drawn = mix(drawn, gas, uGasReady);
    }
    drawn.r *= 0.25 + 1.6 * swell;
    drawn.b += 0.55 * (1.0 - smoothstep(0.12, 0.45, broad));
    return drawn;
  }

  // The archive's own mark on the gas: concentric tracks cut into sectors, one
  // bit in each. Faint until something is being written.
  float written(float r, float angle, float footprint) {
    float span = OUTER - INNER;
    float trackF = clamp((r - INNER) / span, 0.0, 1.0) * uTracks;
    float resolved = 1.0 - smoothstep(0.12, 0.5, footprint * uTracks / span);
    if (resolved <= 0.0) return 0.0;
    float track = floor(trackF);
    float middle = INNER + (track + 0.5) / uTracks * span;
    float sectors = floor(96.0 + track * 9.0);
    float sector = floor(fract((angle - uTime * ORBIT_RATE / pow(middle, 1.5)) / (2.0 * PI) + 4.0) * sectors);
    float bit = hash21(vec2(sector, track) + 0.5);
    float lit = step(0.58 - 0.24 * uIngest, fract(bit * 31.7 + uTime * (0.03 + bit * 0.16)));
    float line = smoothstep(0.5, 0.2, abs(fract(trackF) - 0.5));
    return lit * line * resolved;
  }

  // The horizon, cut into cells of equal area, one bit in each. It gives off no
  // light. The cells show only while something is being written to it, and not
  // at the rim, where they crowd together past telling apart.
  vec3 horizon(vec3 n, float edge) {
    float show = uIngest * smoothstep(0.97, 0.80, edge);
    if (show < 0.004) return vec3(0.0);
    float phi = acos(clamp(n.y, -1.0, 1.0));
    float rowF = phi / PI * 44.0;
    float row = floor(rowF);
    float columns = max(4.0, floor(88.0 * sin((row + 0.5) / 44.0 * PI)));
    float columnF = fract((atan(n.z, n.x) + uTime * 0.05) / (2.0 * PI) + 4.0) * columns;
    float u = fract(columnF);
    float v = fract(rowF);
    float border = min(min(u, 1.0 - u), min(v, 1.0 - v));
    float lattice = smoothstep(0.10, 0.02, border);
    float bit = hash21(vec2(floor(columnF), row) + 0.5);
    float on = step(0.86 - 0.4 * uIngest, fract(bit * 17.3 + uTime * (0.05 + bit * 0.24)));
    return (uMint * lattice * 0.03 + mix(uPaper, uMint, 0.4) * on * smoothstep(0.02, 0.2, border) * 0.055) * show;
  }

  #ifdef SKY
    // One layer of stars on the faces of a cube round the scene.
    vec3 stars(vec3 d, float cells, float size, float keep) {
      vec3 a = abs(d);
      float face;
      vec2 uv;
      if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 1.0 : 2.0; }
      else if (a.y > a.z) { uv = d.xz / a.y; face = d.y > 0.0 ? 3.0 : 4.0; }
      else { uv = d.xy / a.z; face = d.z > 0.0 ? 5.0 : 6.0; }
      vec2 g = uv * cells;
      vec2 cell = floor(g);
      float pick = hash31(vec3(cell, face));
      if (pick > keep) return vec3(0.0);
      vec2 at = cell + 0.25 + 0.5 * vec2(hash31(vec3(cell, face + 11.0)), hash31(vec3(cell, face + 23.0)));
      float away = length(g - at) / (cells * size);
      float magnitude = hash31(vec3(cell, face + 37.0));
      // Few bright, many faint, as the sky has them.
      float light = 0.02 + 1.6 * pow(magnitude, 14.0) + 0.28 * pow(magnitude, 4.0);
      float kelvin = mix(3200.0, 11500.0, pow(hash31(vec3(cell, face + 51.0)), 1.6));
      return colourOf(kelvin) * light * exp(-away * away);
    }

    vec3 sky(vec3 d, float px) {
      float size = max(px * 0.85, 0.0009);
      return stars(d, 22.0, size, 0.20) + 0.6 * stars(d.zxy, 57.0, size * 0.8, 0.13);
    }
  #endif

  ${FILM_GLSL}

  // The light one parcel of the disk adds to a ray, and how much it hides.
  // passed is how much gas the ray goes through there, in disk thicknesses.
  float shine(vec3 p, float r, float passed, float along, float across, float b, float lean,
              inout vec3 light, inout float open) {
    float angle = atan(p.z, p.x);
    vec3 gas = gasAt(p, r, angle, along, across);
    float bits = written(r, angle, along);
    float x = INNER / r;
    float edge = smoothstep(INNER * 0.965, INNER * 1.075, r) * (1.0 - smoothstep(OUTER * 0.55, OUTER, r));

    float g = shift(r, b, lean);
    float kelvin = 6500.0 * pow(x, 0.75) * g * (1.0 + 0.25 * min(gas.g, 2.5));
    // Surface brightness goes as the fourth power of the shift.
    float power = pow(x, 2.6) * g * g * g * g;
    power *= 0.05 + 1.15 * gas.r + 1.6 * gas.g;
    power *= 1.0 + (0.12 + 0.9 * uIngest) * (bits - 0.4) * step(0.001, bits);
    power /= 1.0 + 1.6 * gas.b;

    float taken = 1.0 - exp(-edge * passed * (0.35 + 1.1 * gas.r + 0.9 * gas.b) * pow(x, 0.6));
    light += open * taken * power * colourOf(kelvin);
    open *= 1.0 - taken;
    return taken;
  }

  // Invert the local quadratic for the angle at a given radial sample.
  float skimAngle(float start, float gap, float slope, float bend) {
    return start + 2.0 * gap / (slope + sqrt(max(slope * slope + 2.0 * bend * gap, 1e-6)));
  }

  // Light gathered along one ray, premultiplied, and how much of what lies
  // behind it hides. hit is where along the ray it is mostly drawn from.
  vec4 look(vec3 rd, float px, float rc, vec3 e1, out float hit) {
    float inward = -dot(rd, e1);
    vec3 side = rd + inward * e1;
    float outward = max(length(side), 1e-4);
    vec3 e2 = side / outward;
    float u = RS / rc;
    float v = u * sqrt(1.0 - u) * inward / outward;
    float b = RS / sqrt(v * v + u * u * (1.0 - u));
    // The gas turns from x toward z, so it comes at the camera where this is
    // positive. See geodesic.js.
    float lean = cross(e1, e2).y;
    float tilt = length(vec2(e1.y, e2.y));
    // An eye level with the disk sees its rim, not its face.
    float level = smoothstep(0.055, 0.012, abs(e1.y));
    float farPhi = 0.0;
    bool captured = false;

    vec3 light = vec3(0.0);
    float open = 1.0;
    hit = rc;
    bool marked = false;

    if (b > CLEAR || (inward < 0.0 && rc > CLEAR)) {
      // Too wide to meet the disk. The bend is slight enough to write down.
      float angle = atan(outward, inward);
      farPhi = PI - angle + (inward > 0.0 ? RS / b * (1.0 + cos(angle)) + 2.945 * RS * RS / (b * b) : 0.0);
    } else {
      float phi = 0.0;
      vec2 turn = vec2(1.0, 0.0);
      vec2 stepTurn = vec2(cos(BEND_STEP), sin(BEND_STEP));
      float r1 = rc;
      // Adapt the number of steps between shading decisions, never the
      // Runge-Kutta step itself. Plane crossings are PI apart. At our
      // smaller steps a sign change (or zero) brackets every crossing.
      // Incoming grazing rays can also see gas without crossing the plane.
      int i = 0;
      float height = e1.y;
      while (i < BEND_LIMIT) {
        float uLast, vLast, lastHeight, r0;
        do {
          uLast = u;
          vLast = v;
          lastHeight = height;
          r0 = r1;
          advance(u, v, BEND_STEP);
          phi += BEND_STEP;
          turn = vec2(turn.x * stepTurn.x - turn.y * stepTurn.y, turn.y * stepTurn.x + turn.x * stepTurn.y);
          height = turn.x * e1.y + turn.y * e2.y;
          i++;
          if (u <= 0.0) break;
          r1 = RS / u;
          if (u >= 1.0 || (v < 0.0 && r1 > CLEAR)) break;
          if (level > 0.0 && phi < SKIM_END && vLast > 0.0 && r1 < OUTER && r0 > DISK_START) break;
        } while (i < BEND_LIMIT && lastHeight * height > 0.0);
        if (u <= 0.0) {
          farPhi = phi - BEND_STEP * (1.0 - uLast / (uLast - u));
          break;
        }

        if (min(r0, r1) < OUTER && max(r0, r1) > DISK_START) {
          float skim = level * smoothstep(SKIM_END, 0.8, phi);
          if (skim > 0.0 && vLast > 0.0) {
            // On its way in along the disk, inside the gas for a long stretch.
            // Take samples evenly along it, wherever the steps happen to fall.
            float from = min(r0, OUTER);
            float span = (from - max(r1, DISK_START)) / float(SKIMS);
            float bend = pull(uLast);
            // For inward steps across the disk, bend is negative and the
            // angles increase with inverse radius. Over less than
            // PI the sinusoidal height cannot dip closer to zero than both
            // endpoints unless it crosses zero. Cull only on the same side
            // and beyond the largest possible thickness / radius.
            float start = phi - BEND_STEP;
            float first = skimAngle(start, RS / from - uLast, vLast, bend);
            float last = skimAngle(start, RS / max(r1, DISK_START) - uLast, vLast, bend);
            vec2 angles = vec2(first, last);
            vec2 heights = cos(angles) * e1.y + sin(angles) * e2.y;
            const float margin = HEIGHT_CUTOFF * (BASE_THICKNESS / DISK_START + THICKNESS_SLOPE) + 0.001;
            if (last >= first && last - first < PI && heights.x * heights.y > 0.0 &&
                min(abs(heights.x), abs(heights.y)) > margin) span = 0.0;
            int j = 0;
            while (j < SKIMS && span > 0.0 && open > 0.0) {
              float r, uAt, thick, up;
              vec3 p;
              // Advance to the next contributing sample before running
              // weather, anisotropic filtering and optical transfer.
              do {
                r = from - (float(j) + 0.5) * span;
                j++;
                uAt = RS / r;
                float phiAt = skimAngle(start, uAt - uLast, vLast, bend);
                p = r * (cos(phiAt) * e1 + sin(phiAt) * e2);
                thick = BASE_THICKNESS + THICKNESS_SLOPE * r;
                up = p.y / thick;
              } while (j < SKIMS && abs(up) > HEIGHT_CUTOFF);
              if (abs(up) > HEIGHT_CUTOFF || r <= INNER * 0.965) break;
              float vAt2 = max(RS * RS / (b * b) - uAt * uAt * (1.0 - uAt), 0.02 * uAt * uAt);
              float passed = skim * span * sqrt(1.0 + uAt * uAt / vAt2) / thick * exp(-up * up);
              float across = px * length(p - uEye);
              // Gas at another height has sheared to another radius.
              vec3 q = p * (1.0 + 0.07 * up);
              if (shine(q, r, passed, 0.12, across, b, lean, light, open) > 0.04 && !marked) {
                hit = length(p - uEye);
                marked = true;
              }
            }
          }

          // Where in this step the ray meets the disk's plane, on the curve
          // itself (a cubic through both ends), not on the chord.
          float drop = lastHeight - height;
          float t = abs(drop) > 1e-6 ? lastHeight / drop : -1.0;
          if (skim < 1.0 && t >= 0.0 && t < 1.0) {
            float s = 1.0 - t;
            float uAt = s * s * ((1.0 + 2.0 * t) * uLast + t * BEND_STEP * vLast)
                      + t * t * ((3.0 - 2.0 * t) * u - s * BEND_STEP * v);
            float phiAt = phi - s * BEND_STEP;
            float r = RS / uAt;
            if (r > DISK_START && r < OUTER) {
              vec3 p = r * (cos(phiAt) * e1 + sin(phiAt) * e2);
              // How steeply it goes through, and so how much gas it passes.
              float slant = tilt / sqrt(RS * RS / (b * b * uAt * uAt) + uAt);
              float passed = (1.0 - skim) * 1.7725 / (slant + 0.02);
              // Each further half turn squeezes the whole disk into an image
              // some twenty times thinner.
              float across = px * length(p - uEye);
              float along = across * exp(max(0.0, phiAt - PI) * 0.95) / max(slant, 0.07);
              if (shine(p, r, passed, along, across, b, lean, light, open) > 0.04 && !marked) {
                hit = length(p - uEye);
                marked = true;
              }
            }
          }
          if (open < 0.004) break;
        }

        if (u >= 1.0) {
          captured = true;
          float inside = phi - BEND_STEP * (u - 1.0) / max(u - uLast, 1e-5);
          light += open * horizon(cos(inside) * e1 + sin(inside) * e2, min(b / CRITICAL_IMPACT, 1.0));
          open = 0.0;
          break;
        }
        if (v < 0.0 && r1 > CLEAR) {
          farPhi = phi + atan(u, -v);
          break;
        }
        // Still circling when the steps run out: on the edge itself, and dark.
        if (i == BEND_LIMIT) open = 0.0;
      }
    }

    #ifdef SKY
      if (!captured && open > 0.0) {
        // Near the ring the whole sky is squeezed into a hair's breadth.
        float bent = farPhi - PI + atan(outward, inward);
        vec3 behind = sky(cos(farPhi) * e1 + sin(farPhi) * e2, px);
        return vec4(light + open * smoothstep(2.0, 0.8, bent) * behind, 1.0 - open);
      }
    #endif
    return vec4(light, 1.0 - open);
  }

  void main() {
    vec3 rd = normalize(vRay);
    vec3 dx = dFdx(rd);
    vec3 dy = dFdy(rd);
    float px = 0.7071 * length(vec2(length(dx), length(dy)));

    float hit;
    // Keep one copy of the integrator in the fragment program. The photon
    // ring still gets the same four subpixels, and depth comes from the first.
    float rc = length(uEye);
    vec3 e1 = uEye / rc;
    float b = rc * length(cross(rd, e1)) / sqrt(1.0 - RS / rc);
    bool ring = abs(b - CRITICAL_IMPACT * 1.01) < 3.0 * px * rc;
    vec4 seen = vec4(0.0);
    vec2 offset = vec2(0.125, 0.375);
    for (int sampleIndex = 0; sampleIndex < 4; sampleIndex++) {
      float depth;
      seen += look(ring ? normalize(rd + offset.x * dx + offset.y * dy) : rd, px, rc, e1, depth);
      if (sampleIndex == 0) hit = depth;
      if (!ring) break;
      offset = vec2(-offset.y, offset.x);
    }
    if (ring) seen *= 0.25;

    vec3 light = max(seen.rgb, 0.0) * uExposure * (1.0 + 0.18 * uIntensity + 0.25 * uIngest);
    // Straight to a screen: a film curve, then encode. Into a linear pipeline:
    // leave the light alone.
    vec3 display = film(light);
    vec3 outgoing = mix(display, light * uBrightness, uLinearOutput);
    if (max(seen.a, max(outgoing.r, max(outgoing.g, outgoing.b))) < 0.003) discard;
    gl_FragColor = vec4(outgoing, seen.a);

    #ifdef DEPTH
      float t = hit / length(vRay);
      vec2 clip = vClipEye + vClipRay * t;
      gl_FragDepth = clamp(clip.x / clip.y * 0.5 + 0.5, 0.0, 1.0);
    #endif
  }
`;

/**
 * `shared` are the archive's clocks. `sky` draws the stars, which only makes
 * sense where nothing else is behind the hole. `brightness` is how much stronger
 * its light is in a linear pipeline. In a room (`sky` false) each
 * pixel carries the depth of the gas it shows, so furniture can stand in front.
 */
export const createHole = ({ shared, tracks, sky, step = 0.1, brightness = 1 }) => {
  const colours = createColours();
  const uniforms = {
    uEye: { value: new Vector3(0, 0, 10) },
    uTime: shared.uTime,
    uIntensity: shared.uIntensity,
    uIngest: shared.uIngest,
    uLinearOutput: shared.uLinearOutput,
    uTracks: { value: tracks },
    uExposure: { value: 1.5 },
    uBrightness: { value: brightness },
    uGas: { value: null },
    uGasReady: { value: 0 },
    uGasAge: { value: 0 },
    uColours: { value: colours },
    uMint: { value: new Vector3(0.262, 0.871, 0.565) },
    uPaper: { value: new Vector3(0.847, 0.947, 0.905) },
  };
  const material = new ShaderMaterial({
    name: "BlackHole",
    defines: {
      BEND_STEP: f(step),
      BEND_LIMIT: Math.ceil(9.6 / step),
      SKIMS: 14,
      ...(sky ? { SKY: 1 } : { DEPTH: 1 }),
    },
    uniforms,
    vertexShader,
    fragmentShader,
    // Seen from inside, so the camera may stand anywhere, even in the disk.
    side: BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: !sky,
    // Premultiplied: the gas adds its light and hides what is behind it.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(new SphereGeometry(sky ? 60 : disk.outerRadius * 1.1, 48, 32), material);
  mesh.frustumCulled = !sky;
  return {
    mesh,
    setEye: (position) => uniforms.uEye.value.copy(position),
    // `age` is how many seconds ago the gas looked like this.
    setGas: (texture, ready, age = 0) => {
      uniforms.uGas.value = texture;
      uniforms.uGasReady.value = texture ? ready : 0;
      uniforms.uGasAge.value = age;
    },
    dispose: () => colours.dispose(),
  };
};
