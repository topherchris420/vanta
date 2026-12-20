// Approximate the lens point-spread function as a sharp image plus a
// weighted sum of wider and wider blurs. No threshold: a filament can
// drift through the highlights without a halo switching on or off.
import { HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

export const SCATTER = 0.041;
const SPREAD = 0.67;

// The meter, first blur and final image all see the same scene. Folding
// occlusion into this sampler avoids another full-size HDR colour buffer.
// The half-resolution contact term falls away on luminous surfaces.
export const sceneSampler = /* glsl */ `
  uniform sampler2D tDiffuse;
  #ifdef CONTACTS
    uniform sampler2D tContacts;
  #endif
  vec3 radiance(vec2 uv) {
    vec3 c = max(texture2D(tDiffuse, uv).rgb, vec3(0.0));
    #ifdef CONTACTS
      float visibility = texture2D(tContacts, uv).r;
      float peak = max(c.r, max(c.g, c.b));
      c *= mix(1.0, visibility, 0.82 * (1.0 - smoothstep(0.6, 2.0, peak)));
    #endif
    return c;
  }
`;

// Four bilinear fetches at +/- 0.75 source texels give the separable
// [1, 3, 3, 1] / 8 downfilter at 2:1. On the way up, +/- 0.5 texels
// smooths the coarse level before alpha-blending it into its finer parent.
const filter = (contacts, upsample) => new FullScreenQuad(new ShaderMaterial({
  name: upsample ? "StudioScatterUp" : "StudioScatterDown",
  defines: contacts ? { CONTACTS: 1 } : {},
  uniforms: {
    tDiffuse: { value: null },
    tContacts: { value: contacts },
    uStep: { value: new Vector2() },
  },
  transparent: upsample,
  depthWrite: false,
  depthTest: false,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    ${sceneSampler}
    varying vec2 vUv;
    uniform vec2 uStep;
    void main() {
      vec2 a = uStep;
      vec2 b = vec2(a.x, -a.y);
      vec3 sum = radiance(vUv - a) + radiance(vUv + a)
               + radiance(vUv - b) + radiance(vUv + b);
      gl_FragColor = vec4(sum * 0.25, ${upsample ? SPREAD : "1.0"});
    }`,
}));

export function createLensScatter(contacts) {
  const levels = Array.from({ length: contacts ? 5 : 4 }, () =>
    new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
  const down = filter(null, false);
  const first = contacts ? filter(contacts, false) : down;
  const up = filter(null, true);

  const draw = (renderer, quad, source, target, offset) => {
    const { tDiffuse, uStep } = quad.material.uniforms;
    tDiffuse.value = source.texture;
    uStep.value.set(offset / source.width, offset / source.height);
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  return {
    texture: levels[0].texture,
    setSize(width, height) {
      for (const level of levels) {
        width = Math.ceil(width / 2);
        height = Math.ceil(height / 2);
        level.setSize(width, height);
      }
    },
    render(renderer, source) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        draw(renderer, first, source, levels[0], 0.75);
        for (let i = 1; i < levels.length; i++) {
          draw(renderer, down, levels[i - 1], levels[i], 0.75);
        }
        // In-place reconstruction. Each parent keeps (1 - SPREAD) of
        // itself, so a flat field has unit gain at any pyramid depth.
        for (let i = levels.length - 1; i > 0; i--) {
          draw(renderer, up, levels[i], levels[i - 1], 0.5);
        }
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      levels.forEach(level => level.dispose());
      for (const quad of new Set([first, down, up])) {
        quad.material.dispose();
        quad.dispose();
      }
    },
  };
}
