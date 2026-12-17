// Run after exportStudioLight.cjs. For every probe, integrate independent
// unit-light responses along the SAME paths. Transport is linear in source
// radiance, so the browser can relight them without retracing the building.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { Worker, isMainThread, workerData } = require("node:worker_threads");
const { DataUtils } = require("three");
const { COUNT, STRIDE, LIGHTS, SOURCES, position, project } = require("../lib/studio/transport");
const { buildTracer } = require("./studioTracer.cjs");

function emitters(scene) {
  const lights = scene.lights.map(light => {
    const sun = light.type === "DirectionalLight";
    const index = sun ? 0 : light.name.startsWith("Transport/") ? SOURCES.indexOf(light.name.slice(10)) : 1;
    const power = index > 1 ? 1 : light.intensity;
    const direction = light.target?.map((t, i) => light.position[i] - t);
    const length = direction && Math.hypot(...direction);
    return {
      ...light, index, sun,
      direction: direction?.map(v => v / length),
      rgb: light.color.map(c => (index === LIGHTS - 1 ? 1 : c) * power),
      cutoff: Math.cos(light.angle),
      inner: Math.cos(light.angle * (1 - light.penumbra)),
      // Stop just short of the source so its own shade or diffuser does
      // not extinguish it. Small, bare bulbs need less clearance.
      radius: light.name === "Transport/reading" ? 0.26 : light.angle ? 0.12 : 0.16,
    };
  });
  for (let i = 2; i < LIGHTS; i++) {
    if (lights.filter(l => l.index === i).length !== 1) throw Error("Missing or duplicate light: " + SOURCES[i]);
  }
  return lights;
}

function integrator(scene, vertices, samples) {
  const { trace } = buildTracer(scene, vertices);
  const lights = emitters(scene);
  const rho = scene.materials.map(m => m.albedo.map(c => Math.min(0.92, c * (1 - m.metalness))));
  const sample = new Float64Array(3 * LIGHTS);

  function pathSample(x, y, z, dx, dy, dz, random) {
    sample.fill(0);
    let r = 1, g = 1, b = 1;
    for (let depth = 0; depth <= 3; depth++) {
      const hit = trace(x, y, z, dx, dy, dz);
      if (!hit) {
        // Clear sky to the zenith, warm horizon, muted lake below.
        const t = Math.min(1, Math.max(0, dy * 2.5));
        const gain = dy < 0 ? 0.23 : 1;
        sample[0] += r * gain * (1.18 - 0.47 * t);
        sample[1] += g * gain * (1.12 + 0.08 * t);
        sample[2] += b * gain * (0.96 + 0.65 * t);
        return;
      }
      const { distance, nx, ny, nz, material } = hit;
      const e = scene.materials[material].emission;
      sample[3] += r * e[0];
      sample[4] += g * e[1];
      sample[5] += b * e[2];
      if (depth === 3) return;
      x += dx * distance + nx * 0.001;
      y += dy * distance + ny * 0.001;
      z += dz * distance + nz * 0.001;
      const albedo = rho[material];
      r *= albedo[0]; g *= albedo[1]; b *= albedo[2];
      if (Math.max(r, g, b) < 0.002) return;

      // Next-event estimation. Only light reflected off at least one
      // surface enters these terms. The primary hit is lit by WebGL.
      for (const l of lights) {
        let lx, ly, lz, d = Infinity, falloff = 1;
        if (l.sun) {
          [lx, ly, lz] = l.direction;
        } else {
          lx = l.position[0] - x; ly = l.position[1] - y; lz = l.position[2] - z;
          const d2 = lx*lx + ly*ly + lz*lz;
          if (d2 > l.distance*l.distance || d2 < 1e-8) continue;
          d = Math.sqrt(d2);
          lx /= d; ly /= d; lz /= d;
          falloff = (1 - (d / l.distance) ** 4) ** 2 / Math.max(l.radius*l.radius, l.decay && l.decay !== 2 ? d ** l.decay : d2);
          if (l.direction) {
            const cos = lx*l.direction[0] + ly*l.direction[1] + lz*l.direction[2];
            if (cos <= l.cutoff) continue;
            const a = Math.min(1, (cos - l.cutoff) / (l.inner - l.cutoff));
            falloff *= a*a*(3-2*a);
          }
        }
        const cosine = lx*nx + ly*ny + lz*nz;
        if (cosine <= 0 || trace(x, y, z, lx, ly, lz, d - l.radius)) continue;
        const k = l.index * 3;
        const scale = falloff * cosine / Math.PI;
        sample[k] += r * l.rgb[0] * scale;
        sample[k+1] += g * l.rgb[1] * scale;
        sample[k+2] += b * l.rgb[2] * scale;
      }
      // Normalize(n + uniform sphere) samples the cosine hemisphere.
      // Its PDF cancels the Lambertian cosine/π, leaving just albedo.
      const h = random() * 2 - 1;
      const angle = random() * 2 * Math.PI;
      const radial = Math.sqrt(1 - h*h);
      dx = nx + radial * Math.cos(angle); dy = ny + h; dz = nz + radial * Math.sin(angle);
      const s = 1 / Math.sqrt(dx*dx + dy*dy + dz*dz);
      dx *= s; dy *= s; dz *= s;
    }
  }

  const rgb = SOURCES.map((_, i) => sample.subarray(i * 3, i * 3 + 3));
  return (index, target) => {
    const [x, y, z] = position(scene.studio, index);
    let seed = (index + 1) * 1987;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const rotation = random();
    // Fibonacci sphere, rotated independently at every lattice point.
    for (let ray = 0; ray < samples; ray++) {
      const dy = 1 - 2 * (ray + 0.5) / samples;
      const angle = (ray * 0.618033988749895 + rotation) * Math.PI * 2;
      const radius = Math.sqrt(1 - dy*dy);
      const dx = Math.cos(angle) * radius, dz = Math.sin(angle) * radius;
      pathSample(x, y, z, dx, dy, dz, random);
      for (let j = 0; j < LIGHTS; j++) {
        project(target, (j * COUNT + index) * STRIDE, rgb[j], dx, dy, dz, 1 / samples);
      }
    }
  };
}

async function bake(folder, samples, destination) {
  const threads = Math.max(1, Math.min(4, os.availableParallelism() - 1));
  const storage = new SharedArrayBuffer(COUNT * STRIDE * LIGHTS * 4);
  console.time("Transport");
  await Promise.all(Array.from({ length: threads }, (_, first) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { folder, first, threads, samples, storage } });
    worker.on("error", reject);
    worker.on("exit", code => code === 0 ? resolve() : reject(new Error("Worker exited " + code)));
  })));
  const data = new Float32Array(storage);
  if (!data.every(Number.isFinite)) throw Error("Non-finite transport coefficient");
  fs.writeFileSync(destination, Uint16Array.from(data, v => DataUtils.toHalfFloat(v)));
  console.timeEnd("Transport");
  console.log(COUNT * samples, "primary rays,", COUNT, "probes,", LIGHTS, "source groups");
}

if (!isMainThread) {
  const { folder, first, threads, samples, storage } = workerData;
  const scene = JSON.parse(fs.readFileSync(path.join(folder, "scene.json"), "utf8"));
  const mesh = fs.readFileSync(path.join(folder, "mesh.bin"));
  const integrate = integrator(scene, new Float32Array(mesh.buffer, mesh.byteOffset, mesh.length / 4), samples);
  const output = new Float32Array(storage);
  for (let i = first; i < COUNT; i += threads) {
    integrate(i, output);
    if (!first && i % 512 === 0) console.log(i, "/", COUNT);
  }
} else if (require.main === module) {
  const samples = Number(process.argv[3] || 512);
  if (!Number.isInteger(samples) || samples < 1) throw Error("Expected positive integer samples per probe");
  bake(process.argv[2], samples, process.argv[4] || path.resolve(__dirname, "../public/materials/studio/transport.bin"))
    .catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { integrator, emitters };
