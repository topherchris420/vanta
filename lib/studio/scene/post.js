// The last stage of the picture: contact shadows, glow, exposure, and the
// film curve.
//
// A single linear half-float target feeds the meter and a lens scatter
// pyramid. They meet only at the output transform. The Light tier skips
// these steps and renders straight to the screen at a fixed exposure.
//
// The meter never leaves the GPU: the frame's luminance is written into a
// small grid, reduced to one texel, and an adaptation step blends the
// previous exposure toward the new one in a pair of one-texel targets.
import {
  ColorManagement,
  FloatType,
  DepthTexture,
  HalfFloatType,
  NearestFilter,
  NeutralToneMapping,
  RGBAFormat,
  RawShaderMaterial,
  ShaderMaterial,
  SRGBTransfer,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from "three";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { createLensScatter, sceneSampler, SCATTER } from "./lensScatter";
import { createShutter } from "./shutter";
import exposure from "../exposure";

const { EXPOSURE, METER } = exposure;

// The direct-to-canvas fallback uses the standard neutral curve.
// The HDR camera develops the linear image in outputFragment below.
export const TONE_MAPPING = NeutralToneMapping;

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
  ${sceneSampler}
  uniform vec2 uCell;
  varying vec2 vUv;
  float luma(vec2 uv) {
    float l = dot(radiance(uv), vec3(0.2126, 0.7152, 0.0722));
    // Contain invalid samples before reducing the entire frame to one EV.
    return log(l > ${f(METER.floor)} ? min(l, ${f(METER.ceiling)}) : ${f(METER.floor)});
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
  ${sceneSampler}
  uniform sampler2D tExposure;
  uniform sampler2D tScatter;
  uniform float uCompensation;
  uniform vec4 uLens;
  uniform highp sampler2D tDepth;
  uniform vec4 uFocus; // focal distance, 1/near, 1/far, inverse aspect
  uniform mat4 uReproject;
  uniform float uShutter;
  uniform vec2 uPixels;

  // High already has a depth map from ambient occlusion. Integrate a
  // short, centred exposure along each pixel's camera motion. Reject
  // taps across depth discontinuities such as the edge of a window frame.
  vec3 movingLight(vec2 uv, vec3 light) {
    if (uShutter <= 0.) return light;
    float depth = texture2D(tDepth, uv).r;
    vec4 before = uReproject * vec4(vec3(uv, depth) * 2. - 1., 1.);
    if (before.w <= 0.) return light;
    vec2 motion = (.5 * before.xy / before.w + .5 - uv) * uShutter;
    float pixels = length(motion * uPixels);
    if (pixels < .5) return light;
    motion *= min(1., 8. / pixels);
    float invZ = mix(uFocus.y, uFocus.z, depth);
    float weight = 1.;
    for (int i = -2; i <= 2; i++) {
      if (i == 0) continue;
      vec2 tap = uv + motion * (.2 * float(i));
      float tapZ = mix(uFocus.y, uFocus.z, texture2D(tDepth, tap).r);
      float accept = 1. - smoothstep(.035, .10, abs(tapZ - invZ) / invZ);
      light += radiance(tap) * accept;
      weight += accept;
    }
    return light / weight;
  }

  // On the portrait lens, the circle of confusion grows with the
  // difference in reciprocal depths. Reject nearer foreground samples at
  // the edge of the sitter so his silhouette never bleeds into the lake.
  float defocus(vec2 uv) {
    float depth = texture2D(tDepth, uv).r;
    return smoothstep(.09, .93, 1. - uFocus.x * mix(uFocus.y, uFocus.z, depth));
  }
  vec3 portraitLight(vec2 uv) {
    vec3 light = radiance(uv);
    if (uFocus.x <= 0.) return movingLight(uv, light);
    float blur = defocus(uv);
    if (blur < .015) return light;
    vec2 radius = .009 * blur * vec2(uFocus.w, 1.);
    vec2 offset = vec2(1., 0.);
    float weight = 1.;
    for (int i = 0; i < 20; i++) {
      offset = mat2(-.737369, .67549, -.67549, -.737369) * offset;
      vec2 tap = uv + radius * offset * sqrt((float(i)+.5) / 20.);
      float accept = smoothstep(.1, .8, defocus(tap) / blur);
      light += radiance(tap) * accept;
      weight += accept;
    }
    return light / weight;
  }
  #include <colorspace_pars_fragment>
  varying vec2 vUv;

  // Develop in linear RGB. A soft toe with nonzero initial slope keeps
  // detail in the shadows. Scale all channels together to preserve hue.
  // The shoulder joins with unit slope at the knee and approaches white
  // asymptotically, leaving room for detail in bright skies and shades.
  vec3 develop(vec3 c) {
    float peak = max(max(c.r, c.g), c.b);
    c *= (peak + .06) / (peak + .12);
    peak = max(max(c.r, c.g), c.b);
    const float knee = .36;
    if (peak <= knee) return c;
    float excess = peak - knee;
    float compressed = knee + excess / (1. + excess / (1. - knee));
    float white = 1. - 1. / (1. + .13 * (peak - compressed));
    return mix(c * (compressed / peak), vec3(compressed), white);
  }

  // Cool shadows, warm window light. A nearly zero-luminance tint in
  // linear Rec.709, faded at black, paper white and saturated pigments.
  vec3 grade(vec3 c) {
    float y = dot(c, vec3(.2126, .7152, .0722));
    float room = min(min(c.r, min(c.g, c.b)), 1. - max(c.r, max(c.g, c.b)));
    return c + vec3(.045, -.006, -.073) * room * (2. * smoothstep(.035, .325, y) - 1.);
  }

  void main() {
    // Scatter redistributes light. Adding glow here would increase the
    // brightness of a grey card and desaturate the entire frame.
    vec3 light = mix(portraitLight(vUv), texture2D(tScatter, vUv).rgb, ${f(SCATTER)});
    float ev = texture2D(tExposure, vec2(0.5)).r + uCompensation;
    // Off-axis falloff of a lens, including off-centre inspection views.
    vec2 ray = (vUv * 2.0 - 1.0 + uLens.zw) * uLens.xy;
    float c2 = 1.0 / (1.0 + dot(ray, ray));
    vec3 developed = develop(light * exp2(ev) * mix(1.0, c2 * c2, ${f(VIGNETTE)}));
    gl_FragColor = vec4(grade(developed), 1.0);
    #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF(gl_FragColor);
      // Static, sub-code-value dither breaks up bands on smooth plaster.
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (noise - 0.5) / 255.0;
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

class ExposurePass {
  constructor(camera, night, contacts) {
    this.camera = camera;
    this.scatter = createLensScatter(contacts);
    this.contacts = contacts;
    // Set before a frame that must not drift: reduced motion, a frame on
    // demand, a tier change.
    this.instant = true;

    this.meterTarget = smallTarget(METER.width, METER.height);
    this.meterQuad = new FullScreenQuad(
      new ShaderMaterial({
        defines: contacts ? { CONTACTS: 1 } : {},
        uniforms: {
          tDiffuse: { value: null },
          tContacts: { value: contacts },
          uCell: { value: new Vector2(1 / METER.width, 1 / METER.height) },
        },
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

    this.shutter = createShutter();
    this.uniforms = {
      tDiffuse: { value: null },
      tExposure: { value: null },
      tScatter: { value: this.scatter.texture },
      tContacts: { value: contacts },
      uCompensation: { value: 0 },
      uLens: { value: new Vector4() },
      tDepth: { value: null },
      uFocus: { value: new Vector4(0, 0, 0, 0) },
      uReproject: { value: this.shutter.reprojection },
      uShutter: { value: 0 },
      uPixels: { value: new Vector2() },
    };
    this.material = new RawShaderMaterial({
      name: "StudioExposureOutput",
      uniforms: this.uniforms,
      vertexShader: outputShader,
      fragmentShader: outputFragment,
      depthWrite: false,
      depthTest: false,
    });
    this.quad = new FullScreenQuad(this.material);
    this._outputColorSpace = null;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    // Meter scene light independently of flare, vignetting and iris bias.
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

    this.scatter.render(renderer, readBuffer);

    // Expose and develop.
    if (this._outputColorSpace !== renderer.outputColorSpace) {
      this._outputColorSpace = renderer.outputColorSpace;
      const defines = this.contacts ? { CONTACTS: 1 } : {};
      if (ColorManagement.getTransfer(this._outputColorSpace) === SRGBTransfer) defines.SRGB_TRANSFER = "";
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }
    const p = this.camera.projectionMatrix.elements;
    this.uniforms.uLens.value.set(1 / p[0], 1 / p[5], p[8], p[9]);
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tExposure.value = next.texture;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
  }

  // For inspection only: a CPU read of the adapted state. Never called from
  // the frame loop.
  read(renderer) {
    const pixel = new Float32Array(4);
    renderer.readRenderTargetPixels(this.adaptTargets[0], 0, 0, 1, 1, pixel);
    const compensation = this.uniforms.uCompensation.value;
    return { ev: pixel[0] + compensation, logAverage: Math.exp(pixel[1]), target: pixel[2] + compensation, compensation };
  }

  dispose() {
    this.scatter.dispose();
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
  if (tier.post === "none" || !renderer.extensions.has("EXT_color_buffer_float")) return null;

  // Only the scene needs a depth attachment and multisampling. Ask for
  // samples supported by the half-float format itself, which can be fewer
  // than the context-wide maximum.
  const gl = renderer.getContext();
  const counts = tier.samples && gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  const samples = counts?.length ? Math.min(tier.samples, Math.max(...counts)) : 0;
  const size = renderer.getDrawingBufferSize(new Vector2());
  const target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples });

  let occlusion = null;
  if (tier.post === "full") {
    occlusion = new GTAOPass(scene, camera, Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    // Keep the denoised map. The built-in blend would copy the whole
    // colour target twice and darken filaments along with the furniture.
    occlusion.output = GTAOPass.OUTPUT.Off;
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
  }

  const output = new ExposurePass(camera, night, occlusion?.gtaoMap);
  // FXAA operates after the display transfer. Keep the intermediate in
  // display codes and let FXAA copy them directly to the canvas.
  const aa = samples ? null : new FXAAPass();
  const developed = aa ? new WebGLRenderTarget(size.x, size.y, { depthBuffer: false }) : null;
  if (aa) aa.renderToScreen = true;

  const resize = (width, height) => {
    output.shutter.reset();
    output.uniforms.uPixels.value.set(width, height);
    target.setSize(width, height);
    occlusion?.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    output.scatter.setSize(width, height);
    developed?.setSize(width, height);
    aa?.setSize(width, height);
  };
  resize(size.x, size.y);

  let last = 0;
  return {
    render(instant = false, focus = 0, movingView = false) {
      if (focus && !target.depthTexture) {
        // Replace the renderbuffer with a sampleable attachment on first
        // use only. WebGLRenderTarget owns its resize and disposal.
        target.dispose();
        target.depthTexture = new DepthTexture(target.width, target.height);
      }
      output.uniforms.tDepth.value = focus ? target.depthTexture : occlusion?.depthTexture ?? null;
      output.uniforms.uFocus.value.set(focus, 1 / camera.near, 1 / camera.far, 1 / camera.aspect);
      const now = performance.now();
      const dt = last ? Math.min((now - last) / 1000, 0.25) : 0;
      last = now;
      output.instant = instant || !dt;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        occlusion?.render(renderer);
        output.uniforms.uShutter.value = output.shutter.step(camera, dt,
          movingView && !!occlusion && !focus && !instant);
        output.render(renderer, developed, target, dt);
        aa?.render(renderer, null, developed);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    resetExposure() {
      output.reset = true;
      output.shutter.reset();
    },
    setExposureCompensation(stops) {
      output.uniforms.uCompensation.value = exposure.compensationEV(stops);
    },
    readExposure: () => output.read(renderer),
    setSize(width, height, pixelRatio) {
      resize(Math.max(1, Math.floor(width * pixelRatio)), Math.max(1, Math.floor(height * pixelRatio)));
    },
    dispose() {
      occlusion?.gtaoMaterial.dispose();
      occlusion?.dispose();
      output.dispose();
      aa?.dispose();
      developed?.dispose();
      target.dispose();
    },
  };
};
