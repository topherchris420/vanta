// Night falls on the incoming daylight, before tone mapping. Preserve the
// baked directionality, local shadows, lamps, screens and instrument colours.
import { Color, ShaderChunk } from "three";
import daylight from "../daylight";
import { shadePortrait } from "./portrait";
import { directChunk } from "./localLights";
import { surfaceLightChunk, surfaceLightOcclusion } from "./surfaceLight";
import { volumeChunk } from "./daylightVolume";
import { roomProbeChunk } from "./roomProbes";

// The room probes are box-projected but only 128 texels a face, too coarse
// for the mullions. For the boards, project the reflected ray onto the
// window wall so that the panes stay sharp and move with the visitor. Blur
// the openings with distance and break up the reflection with the actual
// oak normal and roughness. No second camera or capture.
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
  outgoingLight += mix(vec3(.22,.12,.056), vec3(.061,.12,.26), uNight) * rim * windowSide;
`;

// Shear along the solar direction so each beam becomes an axis-aligned
// box. Integrate only up to the visible surface, keeping the foreground
// clear without another render pass.
const [sx, sy, sz] = daylight.sunDirection;
const apertures = daylight.WINDOWS.filter(window => window.wall === "north");
const haze = `
  float throughPane(vec3 eye, vec3 invDir, float distanceToSurface, vec2 span, vec2 rise) {
    vec3 a = (vec3(span.x, rise.x, 0.) - eye) * invDir;
    vec3 b = (vec3(span.y, rise.y, 4.6) - eye) * invDir;
    vec3 lo = min(a,b), hi = max(a,b);
    float enter = max(max(lo.x,lo.y),max(lo.z,0.));
    float leave = min(min(hi.x,hi.y),min(hi.z,distanceToSurface));
    float depth = eye.z + .5*(enter+leave)/invDir.z;
    return max(leave-enter,0.) * (1.-smoothstep(.05,4.6,depth));
  }
  vec3 northLight(vec3 viewPosition) {
    float edge = max(cameraPosition.z,abs(cameraPosition.x));
    if (edge >= 5.) return vec3(0.);
    vec3 sight = -viewPosition * mat3(viewMatrix);
    float distanceToSurface = max(length(sight),.0001);
    sight /= distanceToSurface;
    vec3 eye = cameraPosition + vec3(0.,0.,9.);
    vec2 shear = vec2(${sx / sz},${sy / sz});
    float phase = max(dot(sight,vec3(${sx},${sy},${sz})),0.);
    eye.xy -= shear*eye.z;
    sight.xy -= shear*sight.z;
    vec3 invDir = mix(vec3(-1.),vec3(1.),step(vec3(0.),sight))/max(abs(sight),vec3(.0001));
    float path = 0.;
    ${apertures.map(({span, rise}) =>
      `path += throughPane(eye,invDir,distanceToSurface,vec2(${span}),vec2(${rise}));`
    ).join("\n")}
    float falloff = (1.-smoothstep(3.3,5.,edge)) * (.32+.68*phase*phase);
    return mix(vec3(.075,.043,.021),vec3(.009,.018,.041),uNight)*path*falloff;
  }
`;

// Uncharted surfaces receive the full directional field. As it loads,
// cross over from diffuse environment fill to avoid counting the sky twice.
// Keep the specular response of the room probes at full strength.
const volumeLighting = ShaderChunk.lights_fragment_maps.replace(
  "iblIrradiance += getIBLIrradiance( geometryNormal );",
  "if (uVolumeReady < .5) iblIrradiance += getIBLIrradiance( geometryNormal );"
) + `
#if defined( RE_IndirectDiffuse )
  irradiance += bouncedLight(vViewPosition, geometryNormal, 0.);
#endif
`;

export function tintDaylight(root, uNight, probes, volume) {
  root.traverse((object) => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.isMeshStandardMaterial || material.userData.studioDaylight) continue;
      material.userData.studioDaylight = true;
      const glass = material.userData.needsProbe;
      const portrait = object.isSkinnedMesh ? material.name : "";
      const finish = material.userData.oakSheen ? oakSheen : portrait && !material.transparent ? edgeLight : "";
      // Three normally keys these patches by function source, which is
      // identical even when the captured finish differs.
      // Read at compile time: the path-traced surface light arrives after
      // the floor contact capture has already compiled these programs.
      const baked = () => Boolean(material.userData.surfaceLight && material.lightMap);
      material.customProgramCacheKey = () => "studioLight:" + (glass ? "glass" : portrait) + (material.userData.oakSheen ? ":oak" : "") + (baked() ? ":baked" : "") + (probes ? ":rooms" : "");
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uNight = uNight;
        Object.assign(shader.uniforms, volume);
        if (portrait) shadePortrait(shader, portrait);
        let source = shader.fragmentShader;
        if (probes) {
          Object.assign(shader.uniforms, probes);
          source = source.replace("#include <envmap_physical_pars_fragment>", roomProbeChunk);
        }
        if (glass) {
          source = source.replace("#include <lights_fragment_begin>",
            "$&\n reflectedLight.directSpecular = vec3(0.);");
        }
        if (baked()) {
          Object.assign(shader.uniforms, material.userData.surfaceLight);
          source = "#define STUDIO_CHART\nuniform sampler2D uVisibility;\nuniform sampler2D uLampMap;\nuniform float uLampScale;\nuniform float uSurfaceLight;\n" + source
            .replace("#include <lights_fragment_maps>", surfaceLightChunk)
            .replace("#include <aomap_fragment>", surfaceLightOcclusion);
        }
        shader.fragmentShader = "uniform float uNight;\n" + volumeChunk + haze +
          source
            .replace("#include <lights_fragment_begin>", directChunk)
            .replace("#include <lights_fragment_maps>", volumeLighting)
            .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= uIndirect;")
            .replace("#include <opaque_fragment>", finish + `
              outgoingLight += northLight(vViewPosition);
              // Partial adaptation to the warm practical lights and oak.
              // Keep the cooler sky and the self-lit screens independent.
              outgoingLight *= mix(vec3(.83, 1., 1.27), vec3(.94, 1., 1.09), uNight);
              outgoingLight = mix(vec3(dot(outgoingLight, vec3(.2126,.7152,.0722))), outgoingLight, .88);
              #include <opaque_fragment>
            `);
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
    dyn.atelierLight.intensity = 2.15 + 1.2 * t;
    dyn.archiveLight.intensity = 2.4 + 1.1 * t;
  }
  apply(0);
  return {
    setNight(on) { target = on ? 1 : 0; },
    step(dt, reduced) {
      const current = shared.uNight.value;
      if (current === target) return;
      const delta = target - current;
      apply(reduced || Math.abs(delta) < .002 ? target : current + delta * (1 - Math.exp(-dt*4.2)));
    },
  };
}
