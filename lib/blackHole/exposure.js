// The camera for the home page's hole: it takes the scene in linear light,
// scatters some of it in the lens as glass does, and develops the result.
// The studio has its own (studio/scene/post.js).
import { HalfFloatType, ShaderMaterial, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { createLensScatter } from "../studio/scene/lensScatter";
import { FILM_GLSL } from "./hole";

// More than the studio's lens. There the eye has a room to judge by; here the
// glare is all that says how bright the gas is.
const SCATTER = 0.09;

export const createExposure = () => {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const scatter = createLensScatter(null);
  const quad = new FullScreenQuad(new ShaderMaterial({
    name: "ArchiveExposure",
    uniforms: {
      tScene: { value: target.texture },
      tScatter: { value: scatter.texture },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FILM_GLSL}
      uniform sampler2D tScene;
      uniform sampler2D tScatter;
      varying vec2 vUv;
      void main() {
        vec4 seen = texture2D(tScene, vUv);
        vec3 light = mix(max(seen.rgb, 0.0), texture2D(tScatter, vUv).rgb, ${SCATTER});
        // Half a step of noise keeps the long dark falloff from banding.
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        // Premultiplied: the page shows through except where the hole hides it.
        gl_FragColor = vec4(max(film(light) + grain / 255.0, 0.0), clamp(seen.a, 0.0, 1.0));
      }`,
  }));

  return {
    setSize: (width, height) => {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      target.setSize(w, h);
      scatter.setSize(w, h);
    },
    render: (renderer, scene, camera) => {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      scatter.render(renderer, target);
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose: () => {
      target.dispose();
      scatter.dispose();
      quad.material.dispose();
      quad.dispose();
    },
  };
};
