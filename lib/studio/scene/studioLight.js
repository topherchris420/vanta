// Night falls on the incoming daylight, before tone mapping. Preserve the
// baked directionality, local shadows, lamps, screens and instrument colours.
import { Color, ShaderChunk } from "three";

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
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uNight = uNight;
        shader.fragmentShader = "uniform float uNight;\n" +
          shader.fragmentShader.replace("#include <lights_fragment_begin>", fragment);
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
    sun.intensity = 5.2 - 3.85 * t;
    hemi.color.lerpColors(skyDay, skyNight, t);
    hemi.groundColor.lerpColors(oak, slate, t);
    scene.fog.color.lerpColors(dusk, midnight, t);
    shafts.uniforms.uStrength.value = .016 - .012*t;
    shafts.uniforms.uColor.value.lerpColors(sunGold, moonBlue, t);
    dyn.keyLight.intensity = 19 - 8 * t;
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
