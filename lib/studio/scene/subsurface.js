// A local approximation for the WebGL room. Scatter the *diffuse* response
// of each light after shadowing and distance falloff. Three still computes
// the unfiltered reflection, so pores, glints and the grain of a leaf stay
// sharp. No surface copies, depth taps or new render targets.
import { ShaderChunk } from "three";

const diffuse = "reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );";

// Leaves scatter through the blade. Reserve a fraction of the incident light
// for the reverse side, with a forward lobe when looking towards the sun.
const blade = /* glsl */ `
  float back = saturate(-dot(geometryNormal, directLight.direction));
  float alignment = saturate(-dot(geometryViewDir, directLight.direction));
  float through = back * (.63 + .96 * pow2(pow2(alignment)));
  irradiance = mix(irradiance, directLight.color * through, scatterWeight * vec3(.33,.42,.22));
`;

// Average max(N.L, 0) over a small interval on either side of the terminator.
// Red wraps further into shade than blue. Division by 1 + r²/3 restores
// the cosine's integral over [-1,1] separately for each channel.
const skin = /* glsl */ `
  vec3 radius = vec3(.38,.19,.105);
  float cosine = dot(geometryNormal, directLight.direction);
  vec3 ramp = clamp(cosine + radius, vec3(0.), 2. * radius);
  vec3 spread = max(cosine - radius, vec3(0.)) + pow2(ramp) / (4. * radius);
  spread /= 1. + pow2(radius) / 3.;
  irradiance = mix(irradiance, directLight.color * spread, scatterWeight);
`;

// Evaluate the thickness mask once, outside the per-fixture loops. The
// midrib is thicker than the blade, and fades out when narrower than a pixel.
const leafMask = /* glsl */ `
  float footprint = max(fwidth(vUv.x), .001);
  float midrib = (1. - smoothstep(.01, .034 + footprint, abs(vUv.x - .5))) * min(1., .045 / footprint);
  scatterWeight = .72 + .28 * saturate(vUv.y) - .32 * midrib;
`;

// shadePortrait has already located the eyes, face and curls on the atlas.
// Allow a smaller response on the neck and hands outside the facial oval.
const skinMask = "scatterWeight = (.46 + .33 * face) * (1. - socket) * (1. - curls);";

export function scatterSurface(shader, foliage) {
  if (foliage) shader.defines.USE_UV = "";
  const physical = ShaderChunk.lights_physical_pars_fragment;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <lights_physical_pars_fragment>", "float scatterWeight;\n" +
      physical.replace(diffuse, (foliage ? blade : skin) + diffuse))
    .replace("#include <lights_physical_fragment>", (foliage ? leafMask : skinMask) + "\n$&");
}
