// The camera maths the engine needs beyond three.js: a reversed-Z, infinite
// far-plane projection (depth 1 at the near plane, 0 at infinity, so a
// 32-bit float depth buffer keeps its precision across the whole studio) and
// the sub-pixel jitter temporal anti-aliasing accumulates over.

const halton = (index, base) => {
  let result = 0;
  let fraction = 1 / base;
  let i = index;
  while (i > 0) {
    result += (i % base) * fraction;
    i = Math.floor(i / base);
    fraction /= base;
  }
  return result;
};

const JITTER_PHASES = 16;

// Clip-space offset for this frame: Halton(2, 3), within one pixel.
const jitter = (frame, width, height) => {
  const index = (frame % JITTER_PHASES) + 1;
  return [((halton(index, 2) - 0.5) * 2) / width, ((halton(index, 3) - 0.5) * 2) / height];
};

// Column-major, like three.js. Frustum edges follow
// PerspectiveCamera.updateProjectionMatrix, view offset included, so the
// picture and three.js picking agree.
const projectionFromCamera = ({ fov, aspect, near, zoom = 1, view = null }) => {
  let top = (near * Math.tan((Math.PI / 180) * 0.5 * fov)) / zoom;
  let height = 2 * top;
  let width = aspect * height;
  let left = -0.5 * width;
  if (view && view.enabled) {
    left += (view.offsetX * width) / view.fullWidth;
    top -= (view.offsetY * height) / view.fullHeight;
    width *= view.width / view.fullWidth;
    height *= view.height / view.fullHeight;
  }
  const right = left + width;
  const bottom = top - height;
  const m = new Float32Array(16);
  m[0] = (2 * near) / (right - left);
  m[5] = (2 * near) / (top - bottom);
  m[8] = (right + left) / (right - left);
  m[9] = (top + bottom) / (top - bottom);
  m[11] = -1;
  m[14] = near;
  return m;
};

module.exports = { JITTER_PHASES, halton, jitter, projectionFromCamera };
