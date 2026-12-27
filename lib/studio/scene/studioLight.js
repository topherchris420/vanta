// Night falls on the incoming daylight, before tone mapping. Preserve the
// baked directionality, local shadows, lamps, screens and instrument colours.
import { Color, ShaderChunk } from "three";
import daylight from "../daylight";
import { shadePortrait } from "./portrait";
import { scatterSurface } from "./subsurface";
import { shadowChunk } from "./bodyShadow";
import { directChunk } from "./localLights";
import { surfaceLightChunk, surfaceLightOcclusion } from "./surfaceLight";
import { volumeChunk } from "./daylightVolume";
import { roomProbeChunk } from "./roomProbes";

// Sharper than the room probes. Filter the live reflection with the
// boards' grain and roughness. On lighter tiers and during loading, use
// the analytic projection of the north glazing.
const oakSheen = `
  vec3 eyeDir = geometryViewDir * mat3(viewMatrix);
  vec3 hit = cameraPosition - vViewPosition * mat3(viewMatrix);
  if (uReflectionReady > .5) {
    vec4 projected = uReflectionVP * vec4(hit, 1.);
    vec2 coord = .5 + .5 * projected.xy / max(projected.w, .001);
    vec2 edge = min(coord, 1. - coord);
    float cover = smoothstep(0., .06, min(edge.x, edge.y));
    vec3 grain = normal * mat3(viewMatrix);
    vec2 ripple = (mat3(uReflectionVP) * vec3(grain.x, 0., grain.z)).xy;
    vec3 room = textureLod(uReflection, coord + .025 * ripple, 1. + 5. * roughnessFactor).rgb;
    float fresnel = .038 + .55 * pow(1. - clamp(eyeDir.y, 0., 1.), 5.);
    float varnish = cover * fresnel * (1. - roughnessFactor);
    outgoingLight = mix(outgoingLight, room, varnish);
  } else if (abs(hit.x) < 3.38 && hit.z < 4.2 && eyeDir.z > .01) {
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

// Six boards per 1.2 m of the oak scan. Break the repetition at the butt
// joints. Fillet the edges in the shading normal, fading to the actual
// projected width of a seam at grazing angles.
const boardFinish = `
  vec2 course = vMapUv * vec2(.5, 6.);
  course.x += fract(floor(course.y)*.61803);
  vec2 board = floor(course);
  vec2 local = fract(course);
  vec2 metres = vec2(2.4,.2);
  vec2 edge = min(local,1.-local)*metres;
  vec2 span = max(fwidth(vMapUv)*1.2,vec2(.0002));
  vec2 joint = (1.-smoothstep(vec2(0.),span+.002,edge))*min(vec2(1.),.0024/span);
  float wear = max(joint.x,joint.y);
  float stain = fract(sin(dot(mod(board,100.),vec2(12.81,78.3)))*9237.);
  float fibres = texture2D(roughnessMap,vMapUv).g;
  diffuseColor.rgb *= (.904+.19*stain)*(1.-.56*wear);
  roughnessFactor = clamp(roughnessFactor + .05*(stain-.5) + .21*wear, .18, .95);
  vec2 tilt = joint*sign(.5-local)*.28;
  tilt.y += (fibres-.5)*.08;
  normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.y,0.,tilt.x));
`;

// The glazing scatters light through linen, strongest at the outward bow
// of a pleat. The folded selvedge and heading have twice the cloth.
const linenLight = `
  vec3 fabric = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 nFabric = normal * mat3(viewMatrix);
  float oblique = abs(fabric.x) > 9.4 ? abs(nFabric.x) : abs(nFabric.z);
  float singleLayer = smoothstep(.08,.14,fabric.y)*(1.-smoothstep(3.68,3.8,fabric.y));
  float wash = (.18+.82*singleLayer)*(.24+.76*oblique);
  outgoingLight += diffuseColor.rgb * wash * mix(vec3(.82,.63,.42),vec3(.034,.064,.143),uNight);
`;

// Catch the cool light from the glass along the silhouette of the moving
// coat and hair. The painted albedo still carries the face in deep shade.
const edgeLight = `
  vec3 nWorld = normal * mat3(viewMatrix);
  float rim = pow(1. - clamp(dot(normal, geometryViewDir), 0., 1.), 3.);
  float windowSide = smoothstep(-.5, .6, dot(nWorld, vec3(-.57,.51,-.64)));
  outgoingLight += mix(vec3(.098,.068,.037), vec3(.032,.058,.135), uNight) * rim * windowSide;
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
    return mix(vec3(.037,.024,.016),vec3(.009,.018,.041),uNight)*path*falloff;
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

// The opal is thicker between the flutes and under both brass collars.
// Modulate its own emission, keeping the specular reflections from the room.
const opaline = `
  vec3 point = cameraPosition - vViewPosition * mat3(viewMatrix);
  float flute = vUv.x * 32. * (2. * PI);
  float ribs = cos(flute) * (1. - smoothstep(1., 4., fwidth(flute)));
  float diffusion = smoothstep(1.04,1.14,point.y)*(1.-smoothstep(1.21,1.34,point.y));
  totalEmissiveRadiance *= (.32 + .58*diffusion) * (1. + .18*ribs);
`;

// Soft fill from the sky between shafts of direct light. Most of the
// backlighting now comes from the shadowed sun in scatterSurface.
const transmission = `
  vec3 pLeaf = cameraPosition - vViewPosition * mat3(viewMatrix);
  float terrace = max(step(pLeaf.z,-9.),step(pLeaf.x,-10.));
  float facing = abs(dot(geometryNormal,geometryViewDir));
  float sky = mix(.22, .64, terrace) * (1.-.88*uNight) * uIndirect;
  outgoingLight += diffuseColor.rgb * sky * (.45+.55*facing) * vec3(.92,1.,.68);
`;

const breeze = `
  float phase = uBreeze * .68 + position.z * 1.4 + position.x * .78;
  float drift = sin(phase) + .34 * sin(phase * 2.3 + position.y);
  // uv.y runs from the petiole to the tip, so the attachment stays fixed.
  transformed.xy += vec2(.003, .005) * (uv.y * uv.y) * drift;
`;

export function tintDaylight(root, shared, probes, volume) {
  const { uNight, uTime } = shared;
  root.traverse((object) => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.isMeshStandardMaterial || material.userData.studioDaylight) continue;
      material.userData.studioDaylight = true;
      const glass = material.userData.needsProbe || material.userData.windowPane;
      const portrait = object.isSkinnedMesh ? material.name : "";
      const { foliage, linen, floorContact, opaline: shade } = material.userData;
      const detail = floorContact ? "ground" : foliage ? "leaf" : linen ? "linen" : shade ? "opal" : "";
      const finish = foliage ? transmission : linen ? linenLight : material.userData.oakSheen ? oakSheen : portrait && !material.transparent ? edgeLight : "";
      // Three normally keys these patches by function source, which is
      // identical even when the captured finish differs.
      // Read at compile time: the path-traced surface light arrives after
      // the floor contact capture has already compiled these programs.
      const baked = () => Boolean(material.userData.surfaceLight && material.lightMap);
      material.customProgramCacheKey = () => "studioLight:" + detail + ":" + (glass ? "glass" : portrait) + (material.userData.oakSheen ? ":oak" : "") + (baked() ? ":baked" : "") + (probes ? ":rooms" : "");
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uNight = uNight;
        Object.assign(shader.uniforms, volume);
        if (portrait) shadePortrait(shader, portrait, material.userData.eyes);
        if (foliage || portrait === "chrisw_head") scatterSurface(shader, foliage);
        let source = shader.fragmentShader;
        if (floorContact) {
          shader.uniforms.uBody = shared.uBody;
          shader.uniforms.uBodyVisible = shared.uBodyVisible;
          source = shadowChunk + source;
        }
        if (foliage || linen) {
          shader.uniforms.uBreeze = uTime;
          const motion = linen ? `
            float wind = sin(uBreeze*.42 + position.x + position.z);
            float hem = 1.-smoothstep(0.,3.85,position.y);
            transformed.xz += vec2(.013,.018) * wind * hem * hem;
          ` : breeze;
          shader.vertexShader = "uniform float uBreeze;\n" +
            shader.vertexShader.replace("#include <begin_vertex>", "$&" + motion);
        }
        if (material.userData.oakSheen) {
          Object.assign(shader.uniforms, shared.planar);
          source = "uniform mat4 uReflectionVP;\nuniform sampler2D uReflection;\nuniform float uReflectionReady;\n" +
            source.replace("#include <emissivemap_fragment>", "$&" + boardFinish);
        }
        if (shade) {
          shader.defines.USE_UV = "";
          source = source.replace("#include <emissivemap_fragment>", "$&" + opaline);
        }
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
              outgoingLight *= mix(vec3(.86, 1., 1.28), vec3(.94, 1., 1.09), uNight);
              outgoingLight = mix(vec3(dot(outgoingLight, vec3(.2126,.7152,.0722))), outgoingLight, .88);
              #include <opaque_fragment>
            `);
      };
    }
  });
}

const sunGold = new Color(0xffd29e);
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
    sun.intensity = 6.65 - 5 * t;
    hemi.color.lerpColors(skyDay, skyNight, t);
    hemi.groundColor.lerpColors(oak, slate, t);
    scene.fog.color.lerpColors(dusk, midnight, t);
    shafts.uniforms.uStrength.value = .008 - .005*t;
    shafts.uniforms.uColor.value.lerpColors(sunGold, moonBlue, t);
    dyn.keyLight.intensity = 13.2 - 3.6 * t;
    dyn.deskLight.intensity = 1.16 + .38 * t;
    dyn.atelierLight.intensity = 1.48 + 1.0 * t;
    dyn.archiveLight.intensity = 1.3 + 1.4 * t;
  }
  apply(0);
  return {
    setNight(on) { target = on ? 1 : 0; },
    step(dt, reduced) {
      const current = shared.uNight.value;
      if (current === target) return;
      const delta = target - current;
      apply(reduced || Math.abs(delta) < .002 ? target : current + delta * (1 - Math.exp(-dt*2.8)));
    },
  };
}
