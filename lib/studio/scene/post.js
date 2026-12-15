// The last stage of the picture: contact shadows, glow, exposure, and the
// film curve.
//
// Rendered into a multisampled floating-point buffer, the scene then gets
// ground-truth ambient occlusion (so things sit in the room instead of on
// it), a lens glow on whatever is much brighter than paper (the windows,
// lamps, LED strips, screens, the archive), and one output pass that meters
// the frame, exposes it like an eye adapting to the room, and applies the
// film curve. The Light tier skips all of it and renders straight to the
// screen at a fixed exposure.
//
// The meter never leaves the GPU: the frame's luminance is written into a
// small grid, reduced to one texel, and an adaptation step blends the
// previous exposure toward the new one in a pair of one-texel targets.
import {
  ColorManagement,
  FloatType,
  HalfFloatType,
  NearestFilter,
  NeutralToneMapping,
  RGBAFormat,
  RawShaderMaterial,
  ShaderMaterial,
  SRGBTransfer,
  Vector2,
  WebGLRenderTarget,
  AgXToneMapping,
  ACESFilmicToneMapping,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import exposure from "../exposure";

const { EXPOSURE, METER } = exposure;

// The film curve, on every tier. Khronos PBR Neutral: linear through the
// mid-tones, so the warm sun patches keep their hue and saturation (ACES
// pushes them toward yellow and greys them; AgX flattens the whole room), with
// a soft shoulder that rolls a daylit window toward white.
export const TONE_MAPPING = NeutralToneMapping;

// A lens glow: a tight core around the windows and the lamps with a faint
// wide skirt, starting well above paper white so the room itself stays crisp.
const BLOOM = { strength: 0.09, radius: 0.18, threshold: 1.4 };

// Natural vignetting of a lens, cos^4 of the angle off axis, at a fraction
// of its full strength.
const VIGNETTE = 0.24;

const f = (value) => Number(value).toFixed(6);

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// Weighted log luminance of the frame, one cell per metering texel. Four
// bilinear taps per cell; R carries weight * log(L), G the weight.
const meterShader = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uCell;
  varying vec2 vUv;
  float luma(vec2 uv) {
    vec3 c = texture2D(tDiffuse, uv).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return log(clamp(l, ${f(METER.floor)}, ${f(METER.ceiling)}));
  }
  void main() {
    vec2 q = uCell * 0.25;
    float l = 0.25 * (luma(vUv + vec2(-q.x, -q.y)) + luma(vUv + vec2(q.x, -q.y))
                    + luma(vUv + vec2(-q.x, q.y)) + luma(vUv + vec2(q.x, q.y)));
    vec2 p = vec2((vUv.x * 2.0 - 1.0) / ${f(METER.sigmaX)},
                  (vUv.y * 2.0 - 1.0 - (${f(METER.centerY)})) / ${f(METER.sigmaY)});
    float w = ${f(METER.edgeWeight)} + ${f(1 - METER.edgeWeight)} * exp(-0.5 * dot(p, p));
    gl_FragColor = vec4(w * l, w, 0.0, 1.0);
  }`;

// Exact box reduction of RX x RY source texels into one.
const reduceShader = (rx, ry) => /* glsl */ `
  uniform sampler2D tDiffuse;
  varying vec2 vUv;
  void main() {
    ivec2 base = ivec2(gl_FragCoord.xy) * ivec2(${rx}, ${ry});
    vec2 sum = vec2(0.0);
    for (int y = 0; y < ${ry}; y++)
      for (int x = 0; x < ${rx}; x++)
        sum += texelFetch(tDiffuse, base + ivec2(x, y), 0).rg;
    gl_FragColor = vec4(sum / float(${rx * ry}), 0.0, 1.0);
  }`;

// One step of adaptation, in stops. Mirrors targetEV and adapt in
// lib/studio/exposure.js.
const adaptShader = /* glsl */ `
  uniform sampler2D tAverage;
  uniform sampler2D tPrevious;
  uniform float uBrighten;
  uniform float uDarken;
  uniform float uReset;
  uniform float uNight;
  varying vec2 vUv;
  void main() {
    vec2 m = texelFetch(tAverage, ivec2(0), 0).rg;
    float logL = m.g > 0.0 ? m.r / m.g : log(${f(EXPOSURE.reference)});
    float target = log2(${f(EXPOSURE.key / EXPOSURE.reference)})
      - ${f(EXPOSURE.strength)} * (logL / log(2.0) - log2(${f(EXPOSURE.reference)}))
      - ${f(EXPOSURE.nightBias)} * uNight;
    target = clamp(target, ${f(EXPOSURE.minEV)},
      mix(${f(EXPOSURE.maxEV)}, ${f(EXPOSURE.nightMaxEV)}, uNight));
    float current = texelFetch(tPrevious, ivec2(0), 0).r;
    float rate = uReset > 0.5 ? 1.0 : (target < current ? uBrighten : uDarken);
    gl_FragColor = vec4(current + (target - current) * rate, logL, target, 1.0);
  }`;

// Exposure, vignette, tone mapping and the sRGB transfer in one pass.
const outputShader = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  attribute vec3 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const outputFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tExposure;
  uniform float uMetered;
  uniform float uFixed;
  uniform vec2 uLens;
  uniform float uVignette;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
    float ev = texture2D(tExposure, vec2(0.5)).r;
    gl_FragColor.rgb *= mix(uFixed, exp2(ev), uMetered);
    // Off-axis falloff of a lens: cos^4 of the ray angle.
    vec2 ray = (vUv * 2.0 - 1.0) * uLens;
    float c = inversesqrt(1.0 + dot(ray, ray));
    gl_FragColor.rgb *= mix(1.0, c * c * c * c, uVignette);
    #if defined( ACES_FILMIC_TONE_MAPPING )
      gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
    #elif defined( AGX_TONE_MAPPING )
      gl_FragColor.rgb = AgXToneMapping(gl_FragColor.rgb);
    #elif defined( NEUTRAL_TONE_MAPPING )
      gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);
    #endif
    #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF(gl_FragColor);
    #endif
  }`;

const smallTarget = (width, height, type = HalfFloatType) =>
  new WebGLRenderTarget(width, height, {
    type,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });

class ExposurePass extends Pass {
  constructor(camera, night) {
    super();
    this.isOutputPass = true;
    this.camera = camera;
    // Set before a frame that must not drift: reduced motion, a frame on
    // demand, a tier change.
    this.instant = true;
    this.vignette = VIGNETTE;

    this.meterTarget = smallTarget(METER.width, METER.height);
    this.meterQuad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, uCell: { value: new Vector2(1 / METER.width, 1 / METER.height) } },
        vertexShader,
        fragmentShader: meterShader,
        depthTest: false,
        depthWrite: false,
      })
    );

    // 128 x 64 -> 32 x 16 -> 8 x 4 -> 2 x 1 -> 1 x 1.
    this.reductions = [];
    let width = METER.width;
    let height = METER.height;
    while (width > 1 || height > 1) {
      const rx = Math.min(4, width);
      const ry = Math.min(4, height);
      width = Math.ceil(width / rx);
      height = Math.ceil(height / ry);
      this.reductions.push({
        target: smallTarget(width, height, FloatType),
        quad: new FullScreenQuad(
          new ShaderMaterial({
            uniforms: { tDiffuse: { value: null } },
            vertexShader,
            fragmentShader: reduceShader(rx, ry),
            depthTest: false,
            depthWrite: false,
          })
        ),
      });
    }

    this.adaptTargets = [smallTarget(1, 1, FloatType), smallTarget(1, 1, FloatType)];
    this.adaptUniforms = {
      tAverage: { value: null },
      tPrevious: { value: null },
      uBrighten: { value: 1 },
      uDarken: { value: 1 },
      uReset: { value: 1 },
      uNight: night ?? { value: 0 },
    };
    this.adaptQuad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: this.adaptUniforms,
        vertexShader,
        fragmentShader: adaptShader,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.reset = true;

    this.uniforms = {
      tDiffuse: { value: null },
      tExposure: { value: null },
      toneMappingExposure: { value: 1 },
      uMetered: { value: 1 },
      uFixed: { value: 1 },
      uLens: { value: new Vector2(1, 1) },
      uVignette: { value: VIGNETTE },
    };
    this.material = new RawShaderMaterial({
      name: "StudioExposureOutput",
      uniforms: this.uniforms,
      vertexShader: outputShader,
      fragmentShader: outputFragment,
    });
    this.quad = new FullScreenQuad(this.material);
    this._outputColorSpace = null;
    this._toneMapping = null;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    // Meter.
    this.meterQuad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.meterTarget);
    this.meterQuad.render(renderer);
    let source = this.meterTarget;
    this.reductions.forEach(({ target, quad }) => {
      quad.material.uniforms.tDiffuse.value = source.texture;
      renderer.setRenderTarget(target);
      quad.render(renderer);
      source = target;
    });

    // Adapt.
    const [previous, next] = this.adaptTargets;
    const instant = this.instant || this.reset;
    this.adaptUniforms.tAverage.value = source.texture;
    this.adaptUniforms.tPrevious.value = previous.texture;
    this.adaptUniforms.uReset.value = instant ? 1 : 0;
    this.adaptUniforms.uBrighten.value = exposure.adaptationRate(deltaTime, { brightening: true });
    this.adaptUniforms.uDarken.value = exposure.adaptationRate(deltaTime, { brightening: false });
    renderer.setRenderTarget(next);
    this.adaptQuad.render(renderer);
    this.adaptTargets.reverse();
    this.reset = false;

    // Expose and develop.
    if (this._outputColorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping) {
      this._outputColorSpace = renderer.outputColorSpace;
      this._toneMapping = renderer.toneMapping;
      const defines = {};
      if (ColorManagement.getTransfer(this._outputColorSpace) === SRGBTransfer) defines.SRGB_TRANSFER = "";
      if (this._toneMapping === ACESFilmicToneMapping) defines.ACES_FILMIC_TONE_MAPPING = "";
      else if (this._toneMapping === AgXToneMapping) defines.AGX_TONE_MAPPING = "";
      else if (this._toneMapping === NeutralToneMapping) defines.NEUTRAL_TONE_MAPPING = "";
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }
    const tanHalf = Math.tan(((this.camera.fov ?? 60) * Math.PI) / 360);
    this.uniforms.uLens.value.set(tanHalf * (this.camera.aspect ?? 1), tanHalf);
    this.uniforms.uVignette.value = this.vignette;
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tExposure.value = next.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (!this.renderToScreen && this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  // For inspection only: a CPU read of the adapted state. Never called from
  // the frame loop.
  read(renderer) {
    const pixel = new Float32Array(4);
    renderer.readRenderTargetPixels(this.adaptTargets[0], 0, 0, 1, 1, pixel);
    return { ev: pixel[0], logAverage: Math.exp(pixel[1]), target: pixel[2] };
  }

  dispose() {
    this.meterTarget.dispose();
    this.meterQuad.dispose();
    this.meterQuad.material.dispose();
    this.reductions.forEach(({ target, quad }) => {
      target.dispose();
      quad.material.dispose();
      quad.dispose();
    });
    this.adaptTargets.forEach((target) => target.dispose());
    this.adaptQuad.material.dispose();
    this.adaptQuad.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

// Light is not a surface. Anything drawn additively or through alpha (shafts,
// glows, glass, the archive's platter and lensing) must not occlude.
const occludes = (object) => {
  if (object.userData.noOcclusion) return false;
  if (object.isSprite) return false;
  if (!object.isMesh) return true;
  const material = Array.isArray(object.material) ? object.material[0] : object.material;
  return !(material && (material.transparent || material.userData?.noOcclusion));
};

export const createPost = ({ renderer, scene, camera, tier, night }) => {
  if (tier.post === "none") return null;

  const size = renderer.getDrawingBufferSize(new Vector2());
  const target = new WebGLRenderTarget(size.x, size.y, {
    type: HalfFloatType,
    samples: tier.samples,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  let occlusion = null;
  if (tier.post === "full") {
    occlusion = new GTAOPass(scene, camera, Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    const resizeOcclusion = occlusion.setSize.bind(occlusion);
    occlusion.setSize = (width, height) => resizeOcclusion(Math.ceil(width / 2), Math.ceil(height / 2));
    occlusion.blendIntensity = 0.82;
    occlusion.updateGtaoMaterial({
      radius: 0.32,
      distanceExponent: 1.3,
      thickness: 0.55,
      scale: 1.15,
      samples: 12,
      distanceFallOff: 1,
    });
    occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 10, rings: 2, samples: 12 });
    const hide = occlusion._overrideVisibility.bind(occlusion);
    occlusion._overrideVisibility = () => {
      hide();
      scene.traverse((object) => {
        if (object.visible && (object.isMesh || object.isSprite) && !occludes(object)) {
          object.visible = false;
          occlusion._visibilityCache.push(object);
        }
      });
    };
    composer.addPass(occlusion);
  }

  const bloom = new UnrealBloomPass(new Vector2(size.x, size.y), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  composer.addPass(bloom);
  const output = new ExposurePass(camera, night);
  composer.addPass(output);
  // Balanced has no multisampling. Smooth the instrument wires and the
  // window frames after tone mapping. Light still bypasses the composer.
  const aa = tier.samples ? null : new FXAAPass();
  if (aa) composer.addPass(aa);

  let last = 0;
  return {
    composer,
    // `instant`: converge the exposure in this frame (reduced motion, or a
    // frame drawn on demand), instead of adapting over time.
    render(instant = false) {
      const now = performance.now();
      const dt = last ? Math.min((now - last) / 1000, 0.25) : 0;
      last = now;
      output.instant = instant || !dt;
      composer.render(dt);
    },
    // The next frame meters from scratch (a new room, a cut, a tier change).
    resetExposure() {
      output.reset = true;
    },
    readExposure: () => output.read(renderer),
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
    dispose() {
      occlusion?.dispose();
      bloom.dispose();
      output.dispose();
      aa?.dispose();
      composer.dispose();
      target.dispose();
    },
  };
};
