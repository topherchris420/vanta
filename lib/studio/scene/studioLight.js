// Night falls on the incoming daylight, before tone mapping. Preserve the
// baked directionality, local shadows, lamps, screens and instrument colours.
import { Color, ShaderChunk } from "three";

// The room probe has only one viewpoint. For the boards, project the
// reflected ray onto the window wall so that highlights move with the
// visitor. Blur the openings with distance and break up the reflection
// with the actual oak normal and roughness. No second camera or capture.
const oakSheen = `
  vec3 eyeDir = geometryViewDir * mat3(viewMatrix);
  vec3 hit = cameraPosition - vViewPosition * mat3(viewMatrix);
  if (abs(hit.x) < 3.38 && hit.z < 4.2 && eyeDir.z > .01) {
    vec3 n = normalize(mix(vec3(0.,1.,0.), normal * mat3(viewMatrix), .32));
    vec3 ray = reflect(-eyeDir, n);
    float travel = (hit.z + 9.2) / max(-ray.z, .01);
    vec2 glass = hit.xy + ray.xy * travel;
    float blur = .06 + travel * (.032 + .09 * roughnessFactor);
    float pane = 1. - smoothstep(.88 - blur, .98 + blur, abs(abs(glass.x) - 2.275));
    pane *= 1. - smoothstep(1.82 - blur, 1.93 + blur, abs(glass.y - 1.93));
    float visible = smoothstep(.12, .55, -ray.z) * (1. - smoothstep(2.6, 3.38, abs(hit.x)));
    float fresnel = .045 + .38 * pow(1. - clamp(eyeDir.y, 0., 1.), 4.);
    vec3 windowLight = mix(vec3(1.1,.74,.44), vec3(.11,.24,.53), uNight);
    outgoingLight += windowLight * pane * visible * fresnel * (1. - roughnessFactor);
  }
`;

// Catch the cool light from the glass along the silhouette of the moving
// coat and hair. The painted albedo still carries the face in deep shade.
const edgeLight = `
  vec3 nWorld = normal * mat3(viewMatrix);
  float rim = pow(1. - clamp(dot(normal, geometryViewDir), 0., 1.), 3.);
  float windowSide = smoothstep(-.5, .6, dot(nWorld, vec3(-.57,.51,-.64)));
  outgoingLight += mix(vec3(.34,.21,.095), vec3(.075,.16,.34), uNight) * rim * windowSide;
`;

export function tintDaylight(root, uNight) {
  const fragment = ShaderChunk.lights_fragment_begin.replace(
    "irradiance += getLightProbeGridIrradiance",
    "irradiance += mix(vec3(1.), vec3(.025,.095,.32), uNight) * getLightProbeGridIrradiance"
  );
  root.traverse((object) => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.isMeshStandardMaterial || material.userData.studioDaylight) continue;
      material.userData.studioDaylight = true;
      const finish = material.userData.oakSheen ? oakSheen : object.isSkinnedMesh ? edgeLight : "";
      // Three normally keys these patches by function source, which is
      // identical even when the captured finish differs.
      material.customProgramCacheKey = () => "studioLight:" + finish;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uNight = uNight;
        shader.fragmentShader = "uniform float uNight;\n" +
          shader.fragmentShader
            .replace("#include <lights_fragment_begin>", fragment)
            .replace("#include <opaque_fragment>", finish + "\n#include <opaque_fragment>");
      };
    }
  });
}

const sunGold = new Color(0xffcc95);
const moonBlue = new Color(0x84b7ff);
const skyDay = new Color(0xddeaff);
const skyNight = new Color(0x82afff);
const oak = new Color(0xa17f62);
const slate = new Color(0x645971);
const dusk = new Color(0x6e5c4a);
const midnight = new Color(0x18213d);

export function lightStudio({ sun, hemi, scene, dyn, shafts, shared }) {
  let target = 0;
  function apply(t) {
    shared.uNight.value = t;
    sun.color.lerpColors(sunGold, moonBlue, t);
    sun.intensity = 6.15 - 4.5 * t;
    hemi.color.lerpColors(skyDay, skyNight, t);
    hemi.groundColor.lerpColors(oak, slate, t);
    scene.fog.color.lerpColors(dusk, midnight, t);
    shafts.uniforms.uStrength.value = .016 - .012*t;
    shafts.uniforms.uColor.value.lerpColors(sunGold, moonBlue, t);
    dyn.keyLight.intensity = 17 - 6 * t;
    dyn.deskLight.intensity = 1.16 + .38 * t;
    dyn.globeLight.intensity = 1.5 + .9 * t;
    dyn.archiveLight.intensity = 2.4 + 1.1 * t;
  }
  apply(0);
  return {
    // A single reflection map is reused at all hours. Keep its source
    // independent of the light setting when the last surface finishes.
    withDaylight(capture) {
      const previous = shared.uNight.value;
      if (!previous) return capture();
      apply(0);
      try {
        return capture();
      } finally {
        apply(previous);
      }
    },
    setNight(on) { target = on ? 1 : 0; },
    step(dt, reduced) {
      const current = shared.uNight.value;
      if (current === target) return;
      const delta = target - current;
      apply(reduced || Math.abs(delta) < .002 ? target : current + delta * (1 - Math.exp(-dt*4.2)));
    },
  };
}
