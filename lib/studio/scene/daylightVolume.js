// Precomputed radiance transfer. The tracer stores visibility, colour
// bleeding and three diffuse bounces per source. The runtime linearly
// recombines those responses at the current light powers (transport.js).
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, Vector3 } from "three";
import transport from "../transport";

const { GRID, COUNT, STRIDE, LIGHTS, PENDANTS, position, prepare, relight } = transport;
const [nx, ny, nz] = GRID.counts;

export const volumeChunk = /* glsl */ `
  uniform highp sampler3D uTransport;
  uniform vec3 uVolumeMin;
  uniform vec3 uVolumeMax;
  uniform float uVolumeReady;
  uniform float uIndirect;

  vec3 bouncedLight(vec3 eyePosition, vec3 normalView, float correction) {
    vec3 p = cameraPosition - eyePosition * mat3(viewMatrix);
    vec3 n = normalView * mat3(viewMatrix);
    vec3 size = vec3(${nx}., ${ny}., ${nz}.);
    // Bias toward the visible half-space to avoid sampling from the far
    // side of a wall. Clamp to texel centres for seamless trilinear taps.
    vec3 grid = (p - uVolumeMin) / (uVolumeMax - uVolumeMin) * (size - 1.) + n * .55;
    vec3 uv = (clamp(grid, vec3(0.), size - 1.) + .5) / size;
    uv.z = (uv.z + correction * 3.) / 6.;
    vec4 axis = vec4(1., n);
    vec3 light = vec3(
      dot(texture(uTransport, uv), axis),
      dot(texture(uTransport, uv + vec3(0., 0., 1./6.)), axis),
      dot(texture(uTransport, uv + vec3(0., 0., 2./6.)), axis)
    );
    return mix(max(light, vec3(0.)), light, correction);
  }
`;

export function createDaylightVolume(studio, surfaces, onReady) {
  const data = new Uint16Array(2 * COUNT * STRIDE);
  const texture = new Data3DTexture(data, nx, ny, nz * 6);
  texture.type = HalfFloatType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const uniforms = {
    uTransport: { value: texture },
    uVolumeMin: { value: new Vector3(...position(studio, 0)) },
    uVolumeMax: { value: new Vector3(...position(studio, COUNT - 1)) },
    uVolumeReady: { value: 0 },
    uIndirect: { value: 1 },
  };
  let basis, updates = 0;
  const powers = new Float32Array(10);
  const previous = new Float32Array(10);
  surfaces.binary("transport.bin", (buffer) => {
    if (buffer.byteLength !== LIGHTS * COUNT * STRIDE * 2) return;
    basis = prepare(new Uint16Array(buffer), DataUtils.fromHalfFloat);
    if (!basis.every(Number.isFinite)) {
      basis = null;
      return;
    }
    onReady();
  });

  return {
    uniforms,
    get updates() { return updates; },
    update(night, pendants, reading, monitor) {
      if (!basis) return;
      powers[0] = night;
      for (let i = 0; i < PENDANTS.length; i++) powers[i+1] = 13 * pendants.get(PENDANTS[i]);
      powers[6] = reading.intensity;
      powers[7] = monitor.intensity * monitor.color.r;
      powers[8] = monitor.intensity * monitor.color.g;
      powers[9] = monitor.intensity * monitor.color.b;
      // The tiny bulb flicker affects direct light only. Avoid rebuilding
      // and uploading a field on every frame of a still room.
      const endpoint = (night === 0 || night === 1) && night !== previous[0];
      if (updates && !endpoint && !powers.some((p, i) => Math.abs(p - previous[i]) > (i === 0 ? .004 : i <= 5 ? .09 : .02))) return;
      previous.set(powers);
      relight(basis, powers, data, DataUtils.toHalfFloat);
      texture.needsUpdate = true;
      uniforms.uVolumeReady.value = 1;
      updates++;
    },
    dispose() { texture.dispose(); basis = null; },
  };
}
