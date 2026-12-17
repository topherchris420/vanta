// Export the studio as the browser builds it, for the offline light bakes.
// node scripts/exportStudioLight.cjs http://localhost:3000 /tmp/studio-light
// Writes scene.json (materials, lights, charts, probe grid) and mesh.bin, a
// packed list of world-space triangles: position, normal and chart UV.
const { chromium } = (() => {
  try { return require("playwright-core"); } catch { return require("playwright"); }
})();
const fs = require("node:fs");
const path = require("node:path");

async function exportScene(origin, folder) {
  fs.mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 480, height: 360 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(240000);
    await page.goto(new URL("/studio?inspect", origin).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__vantaStudio?.debug().probe);
    const summary = await page.evaluate(() => {
      const api = window.__vantaStudio;
      api.setCovered(true);
      const { scene, contactSurfaces } = api.debug();
      scene.updateMatrixWorld(true);
      const linear = c => [c.r, c.g, c.b];
      const toLinear = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      // The mean colour of a texture, as the light sees it from a distance.
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      const average = (texture) => {
        const image = texture?.image;
        if (!image || !(image.width || image.videoWidth)) return null;
        try {
          context.clearRect(0, 0, 32, 32);
          context.drawImage(image, 0, 0, 32, 32);
          const data = context.getImageData(0, 0, 32, 32).data;
          const sum = [0, 0, 0];
          let weight = 0;
          for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3] / 255;
            for (let c = 0; c < 3; c++) {
              const v = data[i + c] / 255;
              sum[c] += (texture.colorSpace === "srgb" ? toLinear(v) : v) * a;
            }
            weight += a;
          }
          return weight ? sum.map(v => v / weight) : null;
        } catch { return null; }
      };
      const materials = [], materialIndex = new Map(), meshes = [];
      const describe = (material) => {
        if (materialIndex.has(material)) return materialIndex.get(material);
        const tint = average(material.map);
        const albedo = material.color ? linear(material.color).map((v, c) => v * (tint?.[c] ?? 1)) : [0.5, 0.5, 0.5];
        let emission = [0, 0, 0];
        if (material.isMeshBasicMaterial) emission = albedo.slice();
        else if (material.emissive) {
          const glow = average(material.emissiveMap);
          emission = linear(material.emissive).map((v, c) => v * (material.emissiveIntensity ?? 1) * (glow?.[c] ?? 1));
        }
        const index = materials.length;
        materials.push({
          name: material.name || material.type,
          albedo: material.isMeshBasicMaterial ? [0, 0, 0] : albedo,
          emission,
          roughness: material.roughness ?? 1,
          metalness: material.metalness ?? 0,
          contact: material.userData?.contactSurface ?? null,
        });
        materialIndex.set(material, index);
        return index;
      };
      const opaque = (m) => m && !m.isShaderMaterial && !m.isPointsMaterial && !m.isLineBasicMaterial && !m.isSpriteMaterial &&
        !(m.transparent && (m.opacity ?? 1) < 0.9) && !(m.transmission > 0) && m.visible !== false &&
        !(m.isMeshBasicMaterial && m.blending > 1) && m.colorWrite !== false;
      // The avatar has rigid accessories as well as skinned meshes. If
      // the book loads before the room, it must not cast a permanent
      // shadow in the empty Hall. Respect exclusions on ancestors too.
      const visible = (object) => {
        for (let o = object; o; o = o.parent) if (!o.visible || o.userData.noProbe) return false;
        return true;
      };
      scene.traverse((object) => {
        if (!object.isMesh || object.isSkinnedMesh || object.isInstancedMesh && !object.count) return;
        if (!visible(object) || object.userData.noOcclusion || !object.geometry?.attributes.position) return;
        const material = Array.isArray(object.material) ? null : object.material;
        if (!opaque(material)) return;
        object.geometry.computeBoundingSphere();
        if (object.geometry.boundingSphere.radius > 60) return;
        meshes.push({ object, material: describe(material) });
      });
      window.__studioExport = meshes;
      const lights = [];
      scene.traverse((light) => {
        if (!light.isLight || light.isAmbientLight || light.isHemisphereLight || light.isLightProbeGrid) return;
        const position = light.getWorldPosition(light.position.clone());
        const target = light.target ? light.target.getWorldPosition(light.position.clone()) : null;
        lights.push({
          name: light.name, type: light.type, visible: visible(light),
          position: position.toArray(), target: target?.toArray() ?? null,
          color: linear(light.color), intensity: light.intensity,
          distance: light.distance ?? 0, decay: light.decay ?? 2,
          angle: light.angle ?? 0, penumbra: light.penumbra ?? 0,
          castShadow: light.castShadow,
        });
      });
      return { meshes: meshes.length, materials, lights, charts: contactSurfaces };
    });
    const out = fs.openSync(path.join(folder, "mesh.bin"), "w");
    const records = [];
    let triangles = 0;
    for (let i = 0; i < summary.meshes; i++) {
      const packed = await page.evaluate((index) => {
        const { object, material } = window.__studioExport[index];
        const g = object.geometry;
        const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv1;
        const indices = g.index;
        const count = indices ? indices.count : p.count;
        const copies = object.isInstancedMesh ? object.count : 1;
        // Eight floats a vertex: position, normal, chart UV (-1 if unmapped).
        const data = new Float32Array(count * copies * 8);
        const v = object.position.clone(), w = object.position.clone();
        const world = object.matrixWorld.clone(), local = object.matrixWorld.clone();
        const normalMatrix = new (object.normalMatrix.constructor)();
        let o = 0;
        for (let copy = 0; copy < copies; copy++) {
          if (object.isInstancedMesh) {
            object.getMatrixAt(copy, local);
            world.multiplyMatrices(object.matrixWorld, local);
          }
          normalMatrix.getNormalMatrix(world);
          for (let j = 0; j < count; j++) {
            const k = indices ? indices.getX(j) : j;
            v.fromBufferAttribute(p, k).applyMatrix4(world);
            if (n) w.fromBufferAttribute(n, k).applyMatrix3(normalMatrix).normalize(); else w.set(0, 0, 0);
            data[o++] = v.x; data[o++] = v.y; data[o++] = v.z;
            data[o++] = w.x; data[o++] = w.y; data[o++] = w.z;
            data[o++] = uv ? uv.getX(k) : -1; data[o++] = uv ? uv.getY(k) : -1;
          }
        }
        const bytes = new Uint8Array(data.buffer);
        let s = "";
        for (let k = 0; k < bytes.length; k += 16384) s += String.fromCharCode(...bytes.subarray(k, k + 16384));
        return { material, name: object.name || "", vertices: count * copies, side: object.material.side, data: btoa(s) };
      }, i);
      fs.writeSync(out, Buffer.from(packed.data, "base64"));
      records.push({ material: packed.material, name: packed.name, vertices: packed.vertices, doubleSided: packed.side === 2 });
      triangles += packed.vertices / 3;
    }
    fs.closeSync(out);
    const { WINDOWS, daylightGrid, panoramaYaw, sunDirection } = require("../lib/studio/daylight");
    const layout = require("../lib/studio/layout");
    fs.writeFileSync(path.join(folder, "scene.json"), JSON.stringify({
      ...summary, meshes: records,
      studio: { bounds: layout.STUDIO.bounds, height: layout.STUDIO.height },
      daylight: { WINDOWS, daylightGrid, panoramaYaw, sunDirection },
    }, null, 1));
    console.log(`Exported ${records.length} meshes, ${triangles.toLocaleString()} triangles, ${summary.lights.length} lights.`);
  } finally {
    await browser.close();
  }
}

exportScene(process.argv[2] || "http://localhost:3000", path.resolve(process.argv[3] || "studio-light"))
  .catch(error => { console.error(error); process.exitCode = 1; });
