import { Vector3 } from "three";

// Chrisw's body as capsules for traced shadows: bone to bone, with a radius
// in metres. The head runs on past its joint, `beyond` metres along the
// neck.
const CAPSULES = [
  ["Pelvis", "Neck", 0.15],
  ["Neck", "Head", 0.1, [0.06, 0.16]],
  ...["L", "R"].flatMap((s) => [
    [`${s}_UpperArm`, `${s}_ForeArm`, 0.055],
    [`${s}_ForeArm`, `${s}_Hand`, 0.045],
    [`${s}_Thigh`, `${s}_Calf`, 0.08],
    [`${s}_Calf`, `${s}_Foot`, 0.06],
  ]),
];

// Same metres and joint segments for the traced room and for the WebGL
// floor. Keep the WebGPU buffer layout: two vec4s per limb, radius in a.w.
export function createBodyShadow() {
  const data = new Float32Array(CAPSULES.length * 8);
  const start = new Vector3(), end = new Vector3(), along = new Vector3();
  let owner, parts;
  return {
    data,
    sample(avatar) {
      if (!avatar) return null;
      if (avatar !== owner) {
        owner = avatar;
        parts = CAPSULES.map(([a,b,radius,beyond]) => ({
          a: avatar.getObjectByName(a), b: avatar.getObjectByName(b), radius, beyond,
        }));
        if (parts.some(part => !part.a || !part.b)) parts = null;
      }
      if (!parts) return null;
      parts.forEach(({ a, b, radius, beyond }, i) => {
        a.getWorldPosition(start);
        b.getWorldPosition(end);
        if (beyond) {
          along.subVectors(end, start).normalize();
          start.copy(end).addScaledVector(along, beyond[0]);
          end.addScaledVector(along, beyond[1]);
        }
        start.toArray(data, i * 8);
        data[i * 8 + 3] = radius;
        end.toArray(data, i * 8 + 4);
      });
      return data;
    },
  };
}

// Distance between a floor-to-light ray and each bone in the plane
// normal to the ray. Only attenuate direct light already reaching this
// point. The static architecture maps and baked bounce stay untouched.
export const shadowChunk = `
  #define STUDIO_GROUND
  uniform vec4 uBody[${2 * CAPSULES.length}];
  uniform float uBodyVisible;
  float bodyVisibility(vec3 eyeSpace, vec3 toward, float reach, float spread) {
    if (uBodyVisible < .5) return 1.;
    vec3 floorPoint = cameraPosition + eyeSpace * mat3(viewMatrix);
    vec3 ray = toward * mat3(viewMatrix);
    vec3 hip = uBody[0].xyz - floorPoint;
    // Cheap rejection for the rest of the floor, including the other rooms.
    vec3 miss = hip - ray * clamp(dot(ray,hip),0.,reach);
    if (dot(miss,miss) > 1.69) return 1.;
    float occlusion = 0.;
    for (int i = 0; i < ${CAPSULES.length}; ++i) {
      vec4 a = uBody[2*i];
      vec3 segment = uBody[2*i+1].xyz - a.xyz;
      vec3 projectedBone = segment - ray * dot(segment,ray);
      vec3 delta = a.xyz - floorPoint;
      float t = clamp(-dot(delta,projectedBone) / max(dot(projectedBone,projectedBone),.000001),0.,1.);
      vec3 point = delta + t * segment;
      float distanceToBone = dot(point,ray);
      if (distanceToBone <= 0. || distanceToBone >= reach) continue;
      float separation = length(point - ray*distanceToBone);
      float width = .018 + spread * distanceToBone;
      float shade = 1. - smoothstep(a.w-width, a.w+width, separation);
      occlusion = max(occlusion,shade * min(1.,a.w / width));
    }
    return 1. - .91 * occlusion;
  }
`;
