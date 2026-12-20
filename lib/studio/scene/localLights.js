// Each material would otherwise compile a separate copy of the whole
// physical BRDF for every light. Loop over the fixtures in WebGL 2 and
// reject those outside their reach before evaluating the surface.
// Only the key light casts a dynamic local shadow. Three sorts that
// spotlight first, so its depth sampler can use a constant index.
import { ShaderChunk } from "three";

const begin = ShaderChunk.lights_fragment_begin;
const start = begin.indexOf("#if ( NUM_POINT_LIGHTS > 0 )");
const end = begin.indexOf("#if ( NUM_DIR_LIGHTS > 0 )");

const fixtures = /* glsl */ `
  #if defined(RE_Direct)
    #ifdef STUDIO_CHART
      vec2 lampVisibility = texture2D(uVisibility, vLightMapUv).rg;
    #else
      vec2 lampVisibility = vec2(1.);
    #endif
    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
        PointLight bulb = pointLights[i];
        vec3 offset = bulb.position - geometryPosition;
        if (bulb.distance > 0. && dot(offset, offset) >= bulb.distance * bulb.distance) continue;
        getPointLightInfo(bulb, geometryPosition, directLight);
        if (!directLight.visible) continue;
        directLight.color *= lampVisibility.r;
        RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    #endif
    #if NUM_SPOT_LIGHTS > 0
      for (int i = 0; i < NUM_SPOT_LIGHTS; ++i) {
        SpotLight bulb = spotLights[i];
        vec3 offset = bulb.position - geometryPosition;
        if (bulb.distance > 0. && dot(offset, offset) >= bulb.distance * bulb.distance) continue;
        getSpotLightInfo(bulb, geometryPosition, directLight);
        if (!directLight.visible) continue;
        float visibility = lampVisibility.g;
        #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
          if (i == 0) {
            SpotLightShadow shadow = spotLightShadows[0];
            visibility = receiveShadow ? getShadow(spotShadowMap[0], shadow.shadowMapSize,
              shadow.shadowIntensity, shadow.shadowBias, shadow.shadowRadius, vSpotLightCoord[0]) : 1.;
          }
        #endif
        #ifdef STUDIO_GROUND
          // The broad emitters have a larger penumbra than the sun.
          if (visibility > .01)
            visibility *= bodyVisibility(geometryPosition, directLight.direction, length(offset), .115);
        #endif
        directLight.color *= visibility;
        RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    #endif
  #endif
`;

// Keep Three's normal setup and the directional and hemisphere sections.
export const directChunk = start >= 0 && end > start
  ? begin.slice(0, start) + fixtures + begin.slice(end).replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      `$&
        #ifdef STUDIO_GROUND
          directLight.color *= bodyVisibility(geometryPosition, directLight.direction, 18., .0047);
        #endif
      `)
  : begin;
