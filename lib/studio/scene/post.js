// The last stage of the picture: contact shadows, glow, and the film curve.
//
// Rendered into a multisampled floating-point buffer, the scene then gets
// ground-truth ambient occlusion (so things sit in the room instead of on
// it), bloom on whatever is brighter than paper (lamps, LED strips, screens,
// the archive), and one tone-mapping pass for everything. The Light tier skips
// all of it and renders straight to the screen.
import { HalfFloatType, Vector2, WebGLRenderTarget } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

const BLOOM = { strength: 0.17, radius: 0.4, threshold: 1.15 };

// Light is not a surface. Anything drawn additively or through alpha (shafts,
// glows, glass, the archive's platter and lensing) must not occlude.
const occludes = (object) => {
  if (object.userData.noOcclusion) return false;
  if (object.isSprite) return false;
  if (!object.isMesh) return true;
  const material = Array.isArray(object.material) ? object.material[0] : object.material;
  return !(material && (material.transparent || material.userData?.noOcclusion));
};

export const createPost = ({ renderer, scene, camera, tier }) => {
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
  const output = new OutputPass();
  composer.addPass(output);
  // Balanced has no multisampling. Smooth the instrument wires and the
  // window frames after tone mapping. Light still bypasses the composer.
  const aa = tier.samples ? null : new FXAAPass();
  if (aa) composer.addPass(aa);

  return {
    composer,
    render: () => composer.render(),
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
