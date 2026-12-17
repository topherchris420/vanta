// Soft direct shadows from the fixed local lights. Trace the exported
// triangles into the same UV charts as the diffuse lightmaps. Two groups
// let a desk lamp cast in a different direction from the ceiling spots.
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const { buildTracer } = require("./studioTracer.cjs");
const { emitters } = require("./bakeStudioTransport.cjs");

function visibility(trace, lights, samples) {
  const cdf = new Float64Array(lights.length);
  const delta = [0, 0, 0];
  let seed = 1439;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return (p, axis, sign) => {
    // Importance sample the emitters in proportion to the irradiance
    // that would arrive at this receiver with no objects in the way.
    let total = 0;
    for (let j = 0; j < lights.length; j++) {
      const l = lights[j];
      cdf[j] = total;
      const cosine = (l.position[axis] - p[axis]) * sign;
      if (cosine <= 0) continue;
      const x = l.position[0] - p[0], y = l.position[1] - p[1], z = l.position[2] - p[2];
      const d2 = x*x + y*y + z*z;
      if (d2 >= l.distance * l.distance) continue;
      const d = Math.sqrt(d2);
      let power = l.intensity || 1.15; // reading lamp, half power
      if (l.direction) {
        const cos = (x*l.direction[0] + y*l.direction[1] + z*l.direction[2]) / d;
        if (cos <= l.cutoff) continue;
        const a = Math.min(1, (cos - l.cutoff) / (l.inner - l.cutoff));
        power *= a*a*(3-2*a);
      }
      total += power * cosine / d * (1 - (d / l.distance) ** 4) ** 2 / Math.max(.01, l.decay && l.decay !== 2 ? d ** l.decay : d2);
      cdf[j] = total;
    }
    if (total < .001) return 255;
    // Stratify the CDF, then sample a small spherical diffuser around
    // each selected light. Blockers near the surface cast sharper edges.
    const phase = random(), rotation = random();
    let j = 0, occluded = 0;
    for (let i = 0; i < samples; i++) {
      const weight = total * (i + phase) / samples;
      while (cdf[j] <= weight && j + 1 < lights.length) j++;
      const l = lights[j];
      const radius = l.radius * .87;
      const h = 2*random() - 1;
      const angle = 2 * Math.PI * (rotation + i*.61803398875);
      const r = Math.sqrt(1-h*h) * radius;
      delta[0] = l.position[0] - p[0] + r * Math.cos(angle);
      delta[1] = l.position[1] - p[1] + h * radius;
      delta[2] = l.position[2] - p[2] + r * Math.sin(angle);
      const d = Math.sqrt(delta[0]**2 + delta[1]**2 + delta[2]**2);
      if (d > l.radius && trace(p[0], p[1], p[2], delta[0]/d, delta[1]/d, delta[2]/d, d - l.radius)) occluded++;
    }
    return Math.round(255 * (1 - occluded / samples));
  };
}

async function bake(folder) {
  const scene = JSON.parse(fs.readFileSync(path.join(folder, "scene.json")));
  const mesh = fs.readFileSync(path.join(folder, "mesh.bin"));
  const { trace } = buildTracer(scene, new Float32Array(mesh.buffer, mesh.byteOffset, mesh.length / 4));
  const lights = emitters(scene);
  const point = visibility(trace, lights.filter(l => l.type === "PointLight"), 12);
  const spot = visibility(trace, lights.filter(l => l.type === "SpotLight"), 12);
  const { x, z } = scene.studio.bounds;
  const size = 1024;
  const floor = { size, padding: 0, charts: [
    { x: 0, y: 0, w: size, h: size, axis: 1, sign: 1, plane: .01, min: [x[0],z[0]], max: [x[1],z[1]] },
  ] };

  for (const [name, { size, charts, padding }] of Object.entries({ surface: scene.charts, floor })) {
    console.time(name);
    const data = Buffer.alloc(size*size*3, 255);
    for (const chart of charts) {
      const { axis, sign, plane, min, max, w, h } = chart;
      const [u,v] = [[2,1],[0,2],[0,1]][axis];
      const p = [0,0,0];
      p[axis] = plane + sign * (chart.kind === "top" ? .003 : .012);
      for (let j = -padding; j < h + padding; j++) {
        p[v] = min[1] + (max[1]-min[1])*Math.max(0,Math.min(h-1,j))/(h-1);
        for (let i = -padding; i < w + padding; i++) {
          p[u] = min[0] + (max[0]-min[0])*Math.max(0,Math.min(w-1,i))/(w-1);
          const k = 3 * ((chart.y+j)*size + chart.x+i);
          data[k] = point(p,axis,sign);
          data[k+1] = spot(p,axis,sign);
        }
      }
    }
    await sharp(data, { raw: { width: size, height: size, channels: 3 } })
      .flip().blur(.85).webp({ lossless: true })
      .toFile(path.resolve(__dirname, "../public/materials/studio/" + name + "-visibility.webp"));
    console.timeEnd(name);
  }
}

if (require.main === module) bake(process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
module.exports = { visibility };
