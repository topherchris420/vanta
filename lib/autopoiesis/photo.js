// A visitor can return a piece of actual paper. Four corners define the
// projective map from the printed square into the photograph. We sample
// back through the map, once, so that oblique views do not leave gaps.
function perspective(points) {
  if (points.length !== 4) throw new Error("Mark all four corners.");
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = points;
  const dx1 = x1 - x2, dy1 = y1 - y2;
  const dx2 = x3 - x2, dy2 = y3 - y2;
  const dx3 = x0 - x1 + x2 - x3, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  for (let i = 0; i < points.length; i++) {
    const [a, b] = points[i], [c, d] = points[(i + 1) % 4], [e, f] = points[(i + 2) % 4];
    if (!Number.isFinite(a + b) || (c - a) * (f - b) - (d - b) * (e - a) < 0.002) {
      throw new Error("Choose four distinct corners going clockwise.");
    }
  }
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v, target) => {
    const w = 1 + g * u + h * v;
    target[0] = (a * u + b * v + x0) / w;
    target[1] = (d * u + e * v + y0) / w;
    return target;
  };
}

// Estimate the colour of the blank paper in each quarter. Bounded correction
// protects a dark painting. It is optional, since some paper is meant to be grey.
function gains(data, size, adjust) {
  if (!adjust) return Array.from({ length: 4 }, () => [1, 1, 1]);
  const samples = Array.from({ length: 4 }, () => []);
  const step = Math.max(1, Math.floor(size / 153));
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const i = (y * size + x) * 4;
      const band = Number(x >= size / 2) + 2 * Number(y >= size / 2);
      samples[band].push(i);
    }
  }
  const light = (i) => data[i] + 2 * data[i + 1] + data[i + 2];
  return samples.map((group) => {
    group.sort((a, b) => light(b) - light(a));
    const white = group.slice(0, Math.max(1, Math.floor(group.length * 0.06)));
    return [0, 1, 2].map((k) => {
      const value = white.reduce((total, i) => total + data[i + k], 0) / white.length;
      return Math.min(1.82, Math.max(0.94, [250, 244, 225][k] / Math.max(1, value)));
    });
  });
}

function flatten({ data, width, height }, points, size, adjust = true) {
  const map = perspective(points);
  const pixels = new Uint8ClampedArray(size * size * 4);
  const xy = [0, 0];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      map((x + 0.5) / size, (y + 0.5) / size, xy);
      const u = Math.min(width - 1, Math.max(0, xy[0] * width - 0.5));
      const v = Math.min(height - 1, Math.max(0, xy[1] * height - 0.5));
      const col = Math.floor(u), row = Math.floor(v);
      const i = (row * width + col) * 4;
      const right = col + 1 === width ? 0 : 4;
      const down = row + 1 === height ? 0 : width * 4;
      const result = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) {
        const first = data[i + k] + (u - col) * (data[i + right + k] - data[i + k]);
        const last = data[i + down + k] + (u - col) * (data[i + down + right + k] - data[i + down + k]);
        pixels[result + k] = first + (v - row) * (last - first);
      }
      pixels[result + 3] = 255;
    }
  }
  if (adjust) {
    const [tl, tr, bl, br] = gains(pixels, size, true);
    for (let y = 0; y < size; y++) {
      const v = Math.min(1, Math.max(0, 2 * y / size - 0.5));
      for (let x = 0; x < size; x++) {
        const u = Math.min(1, Math.max(0, 2 * x / size - 0.5));
        const i = 4 * (y * size + x);
        for (let k = 0; k < 3; k++) {
          const a = tl[k] + u * (tr[k] - tl[k]);
          const b = bl[k] + u * (br[k] - bl[k]);
          pixels[i + k] *= a + v * (b - a);
        }
      }
    }
  }
  return { data: pixels, width: size, height: size };
}

module.exports = { perspective, flatten };
