import { Matrix4, Quaternion, Vector3 } from "three";

// The shutter sees only the current picture. Reprojecting its depth tells
// us how far each surface moved without keeping a second colour buffer.
export function createShutter() {
  const previous = new Matrix4();
  const position = new Vector3();
  const orientation = new Quaternion();
  const reprojection = new Matrix4();
  let ready = false;

  return {
    reprojection,
    reset() { ready = false; },
    // Call after the camera's world matrices have been updated for rendering.
    step(camera, dt, enabled) {
      if (!enabled) {
        ready = false;
        return 0;
      }
      const distanceSq = position.distanceToSquared(camera.position);
      const alignment = Math.abs(orientation.dot(camera.quaternion));
      // Ignore cuts (half a metre or 18 degrees), stale frames and stills.
      const moving = ready && dt > 0 && dt <= .1 &&
        distanceSq < .25 && alignment > Math.cos(Math.PI / 20) &&
        (distanceSq > 1e-10 || alignment < 1 - 1e-10);
      if (moving) {
        reprojection.multiplyMatrices(previous, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      }
      previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      position.copy(camera.position);
      orientation.copy(camera.quaternion);
      ready = true;
      // 1/120 s exposure, never longer than a frame.
      return moving ? Math.min(1, 1 / (120 * dt)) : 0;
    },
  };
}
