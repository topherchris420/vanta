// Path-traced indirect light for the shell and the floor, baked offline in
// Blender Cycles by scripts/bakeStudioLight.cjs. The walls, ceiling and
// worktops share the surface-contact chart layout; the floor and rugs share
// its plan projection. Both already sit in the uv1 channel.
//
// Two layers per atlas: daylight (the sky through the glass and the sun's
// bounce) and lamplight (the bounce of every practical lamp and screen).
// Night dims the first and lifts the second. Direct sun and lamp light stay
// real-time, so shadows still move with the avatar.
import { LinearFilter, SRGBColorSpace, TextureLoader } from "three";
import bake from "./surfaceLight.json";

const NIGHT_SKY = "vec3(.025,.095,.32)";

export const surfaceLightChunk = `
#if defined( RE_IndirectDiffuse )
  vec3 bakedDay = texture2D( lightMap, vLightMapUv ).rgb * lightMapIntensity;
  vec3 bakedLamp = texture2D( uLampMap, vLightMapUv ).rgb * uLampScale;
  vec3 baked = bakedDay * mix( vec3( 1. ), ${NIGHT_SKY}, uNight ) + bakedLamp * ( 1. + .45 * uNight );
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    if (max(uSurfaceLight, uVolumeReady) < .5) iblIrradiance += getIBLIrradiance( geometryNormal );
  #endif
  // The atlas already includes the rest pose of the pendants. Apply
  // just the signed change in irradiance as the lamps and screen react.
  vec3 transfer = bouncedLight(vViewPosition, geometryNormal, uSurfaceLight);
  irradiance = max(vec3(0.), mix(irradiance, baked, uSurfaceLight) + transfer);
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
  #endif
#endif
`;

// Restore short-range contacts softened by lightmap filtering. Fade
// most of this term out once the indirect atlas itself is present.
export const surfaceLightOcclusion = `
#ifdef USE_AOMAP
  float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
  reflectedLight.indirectDiffuse *= mix( ambientOcclusion, 1., .65 * uSurfaceLight );
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
  #endif
#endif
`;

export function applySurfaceLight(scene, surfaces, onChange) {
  const loader = new TextureLoader();
  const enabled = { value: 0 };
  const lampScale = { value: bake.scales.lamp };
  const textures = [];
  let pending = 4;
  const load = (name) => {
    const texture = loader.load(`/materials/studio/${name}.webp`, () => {
      pending -= 1;
      if (!pending) enabled.value = 1;
      onChange?.();
    });
    texture.colorSpace = SRGBColorSpace;
    texture.channel = 1;
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = LinearFilter;
    textures.push(texture);
    return texture;
  };
  const atlases = {
    shell: { day: load("surface-light-day"), lamp: load("surface-light-lamp"), visibility: surfaces.occlusion("surface-visibility") },
    floor: { day: load("floor-light-day"), lamp: load("floor-light-lamp"), visibility: surfaces.occlusion("floor-visibility") },
  };
  const receivers = new Set();
  scene.traverse((object) => {
    const material = object.material;
    if (!object.isMesh || !material?.isMeshStandardMaterial || !object.geometry.attributes.uv1) return;
    const kind = material.userData.contactSurface ? "shell" : material.userData.floorContact ? "floor" : null;
    if (!kind || receivers.has(material)) return;
    receivers.add(material);
    material.lightMap = atlases[kind].day;
    material.lightMapIntensity = bake.scales.day;
    material.userData.surfaceLight = {
      uLampMap: { value: atlases[kind].lamp },
      uVisibility: { value: atlases[kind].visibility },
      uLampScale: lampScale, uSurfaceLight: enabled,
    };
    material.needsUpdate = true;
  });
  return {
    receivers: receivers.size,
    get ready() { return enabled.value === 1; },
    dispose() { textures.forEach((texture) => texture.dispose()); },
  };
}
