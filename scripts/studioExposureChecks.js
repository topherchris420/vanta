// Optional GPU regression check. Run with Playwright or playwright-core and
// CHROMIUM_PATH as for studioEntryChecks. No app server or public URL needed.
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { targetEV, compensationEV } = require("../lib/studio/exposure");
const { TIERS } = require("../lib/studio/quality");

const load = (name) => {
  try { return require(name); } catch { return null; }
};
const { chromium } = load("playwright-core") || load("playwright") || {};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));

    // Load the real shaders into an isolated, unlit scene. Only local
    // modules are served, with a small CommonJS wrapper for the pure math.
    await page.route("http://studio.test/**", async (route) => {
      const file = new URL(route.request().url()).pathname;
      if (file === "/") {
        return route.fulfill({ contentType: "text/html", body: `
          <script type="importmap">{"imports":{
            "three":"/node_modules/three/build/three.module.js",
            "three/":"/node_modules/three/"
          }}</script>` });
      }
      if (!/^\/(node_modules\/three|lib\/studio)\//.test(file)) return route.abort();
      const src = await readFile(path.join(__dirname, "..", file.endsWith(".js") ? file : file + ".js"), "utf8");
      const body = file === "/lib/studio/exposure" ? `const module = {}; ${src}\nexport default module.exports;` : src;
      return route.fulfill({ contentType: "text/javascript", body });
    });
    await page.goto("http://studio.test/");
    const results = await page.evaluate(async (tiers) => {
      const THREE = await import("three");
      const { createPost, TONE_MAPPING } = await import("/lib/studio/scene/post.js");
      const renderer = new THREE.WebGLRenderer();
      renderer.toneMapping = TONE_MAPPING;
      // The direct-render fallback has a separate exposure. Catch accidental
      // double application of that multiplier on HDR tiers.
      renderer.toneMappingExposure = 2.4;
      const gl = renderer.getContext();
      const scene = new THREE.Scene();
      scene.background = new THREE.Color();
      const camera = new THREE.PerspectiveCamera(59, 321 / 187, 0.05, 160);
      const results = [];
      for (const tier of tiers) {
        renderer.setSize(321, 187);
        const night = { value: 0 };
        const post = createPost({ renderer, scene, camera, tier, night });
        const rows = [];
        for (const [level, ev, dark] of [[0.12, 0, 0], [0.12, 1, 0], [4, 0, 0], [0.005, 0, 1], [0.12, -5, 0]]) {
          scene.background.setRGB(level, level, level);
          night.value = dark;
          post.setExposureCompensation(ev);
          post.render(true);
          const pixel = new Uint8Array(4);
          gl.readPixels(160, 93, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          rows.push({ level, requested: ev, dark, code: pixel[0], ...post.readExposure() });
        }
        // A 15-pixel emitter leaves a halo outside its silhouette, while
        // the rest of the black frame stays dark.
        scene.background.setRGB(0, 0, 0);
        night.value = 0;
        post.setExposureCompensation(0);
        const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 16, 16) }));
        lamp.position.z = -1.29;
        scene.add(lamp);
        post.render(true);
        const strip = new Uint8Array(4 * 120);
        gl.readPixels(160, 93, 120, 1, gl.RGBA, gl.UNSIGNED_BYTE, strip);
        const halo = strip[4 * 12], black = strip[4 * 119];
        scene.remove(lamp);
        lamp.geometry.dispose();
        lamp.material.dispose();

        renderer.setSize(205, 151);
        post.setSize(137, 101, 1.5);
        post.render(true);
        post.dispose();
        results.push({ rows, halo, black, error: gl.getError(), textures: renderer.info.memory.textures });
      }
      // The direct-render path must be selected before allocating any
      // targets on GPUs that cannot render to float attachments.
      const has = renderer.extensions.has.bind(renderer.extensions);
      renderer.extensions.has = name => name !== "EXT_color_buffer_float" && has(name);
      if (createPost({ renderer, scene, camera, tier: tiers[0] }) !== null) throw Error("HDR fallback unavailable");
      renderer.dispose();
      return results;
    }, [TIERS.medium, TIERS.high, { ...TIERS.high, samples: 0 }]);

    assert.deepEqual(errors, []);
    for (const { rows, halo, black, error, textures } of results) {
      assert.equal(error, 0);
      assert.ok(halo > 20 && black <= 2, `halo ${halo}, black ${black}`);
      assert.equal(textures, 0, "tier changes release all render targets");
      for (const row of rows) {
        assert.ok(Math.abs(row.logAverage / row.level - 1) < 0.005);
        const expected = targetEV(row.level, row.dark) + compensationEV(row.requested);
        assert.ok(Math.abs(row.ev - expected) < 0.005);
        assert.equal(row.ev, row.target);
      }
      // The .18 and .36 flat fields are both below the shoulder.
      // After the toe they are .144 and .315 in linear light.
      assert.ok(Math.abs(rows[0].code - 106) <= 1);
      assert.ok(Math.abs(rows[1].code - 152) <= 1);
      assert.ok(rows[2].code > rows[1].code && rows[2].code < 255);
      assert.ok(rows[3].code > 0 && rows[3].code < rows[0].code);
      assert.equal(rows[4].compensation, -3);
    }
    console.log("ok studio HDR metering, scatter, display transfer and target disposal");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
