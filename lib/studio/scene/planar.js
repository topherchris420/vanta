// The satin boards show the room from below the floor. Keep the captured
// projection with the image, so camera turns between captures don't drag
// the reflection across the oak. Layers 1 and 2 belong to Obscura.
import {
  HalfFloatType, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera,
  Plane, Quaternion, Vector3, Vector4, WebGLRenderTarget,
} from "three";

const REFLECTION = 3;
const flip = new Matrix4().makeScale(1, -1, 1);

export function floorCamera() {
  const camera = new PerspectiveCamera();
  camera.layers.set(REFLECTION);
  camera.userData.studioReflection = true;
  camera.matrixAutoUpdate = false;
  const plane = new Plane();
  const up = new Vector3(0, 1, 0);
  const clip = new Vector4();
  const farCorner = new Vector4();

  function align(eye) {
    // Flip both world Y and local Y to preserve handedness. Mirror the
    // asymmetric projection too when a panel shifts the optical centre.
    camera.matrix.copy(eye.matrixWorld).premultiply(flip).multiply(flip);
    camera.updateMatrixWorld(true);
    camera.near = eye.near;
    camera.far = eye.far;
    const projection = camera.projectionMatrix.copy(eye.projectionMatrix);
    const p = projection.elements;
    p[9] *= -1;
    // Oblique near plane through the boards (Lengyel). Clip the terrace
    // foundation and everything below the floor out of the reflected view.
    plane.set(up, 0).applyMatrix4(camera.matrixWorldInverse);
    clip.set(...plane.normal, plane.constant);
    farCorner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1)
      .applyMatrix4(camera.projectionMatrixInverse.copy(projection).invert());
    const span = clip.dot(farCorner);
    if (span <= .01 || eye.matrixWorld.elements[13] <= 0) return false;
    clip.multiplyScalar(2 / span);
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;
    camera.projectionMatrixInverse.copy(projection).invert();
    return true;
  }
  return { camera, align };
}

// Include the solid room batches and the sitter. Skip interaction markers,
// glass, screen overlays, particles and the receiving floor itself.
export function includeInReflection(root) {
  root.traverse(object => {
    const mat = object.material;
    if (object.isLight || object.userData.studioSky ||
        (object.isMesh && (object.userData.studioStatic || object.isSkinnedMesh || mat?.userData?.foliage) &&
          mat && !mat.transparent && !mat.userData?.oakSheen)) {
      object.layers.enable(REFLECTION);
    }
  });
}

export function createFloorReflection() {
  const mirror = floorCamera();
  const uniforms = {
    uReflection: { value: null },
    uReflectionVP: { value: new Matrix4() },
    uReflectionReady: { value: 0 },
  };
  const lastEye = new Vector3();
  const lastRotation = new Quaternion();
  let target = null, last = -Infinity, captures = 0;

  function dispose() {
    target?.dispose();
    target = null;
    uniforms.uReflection.value = null;
    uniforms.uReflectionReady.value = 0;
    last = -Infinity;
  }

  return {
    uniforms, dispose,
    get captures() { return captures; },
    update(renderer, scene, eye, time, force) {
      const elapsed = time - last;
      // Slow changes in a stationary room need very few captures. Turn
      // between samples using world-space reprojection. Always refresh on
      // a cut, still photograph, or reduced-motion redraw.
      const travel = lastEye.distanceToSquared(eye.position);
      const facing = Math.abs(lastRotation.dot(eye.quaternion));
      const still = travel < .0001 && facing > .99999;
      if (!force && uniforms.uReflectionReady.value && travel < .04 && facing > .996 &&
          elapsed < (still ? .25 : 1 / 12)) return;
      if (!mirror.align(eye)) {
        uniforms.uReflectionReady.value = 0;
        return;
      }
      if (!target) {
        target = new WebGLRenderTarget(256, 160, {
          type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true,
        });
        target.texture.name = "Satin oak reflection";
        uniforms.uReflection.value = target.texture;
      }
      const previous = renderer.getRenderTarget();
      const auto = renderer.shadowMap.autoUpdate;
      try {
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror.camera);
        uniforms.uReflectionVP.value.multiplyMatrices(mirror.camera.projectionMatrix, mirror.camera.matrixWorldInverse);
        uniforms.uReflectionReady.value = 1;
        lastEye.copy(eye.position);
        lastRotation.copy(eye.quaternion);
        last = time;
        captures++;
      } finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.autoUpdate = auto;
      }
    },
  };
}
