// Optional capture tooling; install esbuild and Playwright outside the app bundle.
// The gas is Effekseer's, so the page is given a pretend site to load it from.
const fs = require("node:fs");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const SITE = "http://vanta.test/";
const TYPES = { ".js": "text/javascript", ".wasm": "application/wasm", ".png": "image/png" };
const bundle = buildSync({
  stdin: { resolveDir: process.cwd(), contents: `
    import { WebGLRenderer } from 'three';
    import { createEventHorizonArchive } from './lib/eventHorizonArchive';
    import { createExposure } from './lib/blackHole/exposure';
    import models from './lib/displayPedestalModels.json';
    import signal from './lib/signalExperience';
    const WIDTH = 1280, HEIGHT = 960, FINER = 2;
    const renderer = new WebGLRenderer({ alpha: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(FINER);
    renderer.setSize(WIDTH, HEIGHT);
    const exposure = createExposure();
    exposure.setSize(WIDTH * FINER, HEIGHT * FINER);
    const still = document.createElement('canvas');
    still.width = WIDTH;
    still.height = HEIGHT;
    const context = still.getContext('2d');
    context.imageSmoothingQuality = 'high';
    window.renderArchive = async (index) => {
      const archive = createEventHorizonArchive({ detail: { ...signal.ARCHIVE_DETAIL.full, gasTexels: 2048, lightSteps: 96 }, model: models[index] });
      if (!await archive.ignite(renderer)) throw new Error('The stills need the gas');
      archive.setLinearOutput(true);
      archive.setPixelRatio(FINER);
      archive.resize(WIDTH, HEIGHT);
      archive.settle(9.4);
      archive.develop();
      exposure.render(renderer, archive.scene, archive.camera);
      context.drawImage(renderer.domElement, 0, 0, WIDTH, HEIGHT);
      archive.dispose();
      return still.toDataURL("image/webp", .86);
    };
  ` }, bundle: true, write: false
}).outputFiles[0].text;
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
    page.on("pageerror", (error) => console.error(error.message));
    await page.route(`${SITE}**`, (route) => {
      const name = new URL(route.request().url()).pathname;
      if (name === "/") {
        return route.fulfill({ contentType: "text/html", body: "<!doctype html><html lang=en><title>Vanta artwork export</title><body></body>" });
      }
      const file = path.join("public", name);
      return fs.existsSync(file)
        ? route.fulfill({ contentType: TYPES[path.extname(file)] ?? "application/octet-stream", body: fs.readFileSync(file) })
        : route.fulfill({ status: 404 });
    });
    // The infall is scattered at random. Give every run the same scatter.
    await page.addInitScript(() => {
      let seed = 1912;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    });
    await page.goto(SITE);
    await page.addScriptTag({ content: bundle });
    for (const index of [0,1,2,3]) {
      const data = await page.evaluate(index => window.renderArchive(index), index);
      fs.writeFileSync(`public/event-horizon${index ? "-" + index : ""}.webp`, Buffer.from(data.split(",")[1], "base64"));
    }
    const still = fs.readFileSync("public/event-horizon.webp").toString("base64");
    await page.setContent(`<!doctype html><html lang=en><title>Five notes. One chord.</title><style>
      *{box-sizing:border-box}body{margin:0;background:#090e0e;color:#f7f8ef}
      img{position:absolute;right:-30px;top:0;width:790px;height:630px;object-fit:contain;mask-image:radial-gradient(ellipse,#000 39%, transparent 76%);mix-blend-mode:screen}
      main{isolation:isolate;position:relative;padding:65px;display:grid;align-content:center;height:630px}
      h1{max-width:650px;font:700 108px/.94 Georgia;margin:34px 0;letter-spacing:-.075em}
      em{color:#f4d3a2;font-weight:400}p{font:600 18px/1.3 monospace;letter-spacing:.19em;text-transform:uppercase;color:#a8eecf}
      footer{font:500 17px/1.3 sans-serif;color:#cedcd6}
    </style><img alt="" src="data:image/webp;base64,${still}"><main><p>Vanta / Christopher Woodyard</p>
    <h1>Five notes.<br><em>One chord.</em></h1><footer>Writing · Instruments · Worlds · Art · Music</footer></main>`);
    await page.screenshot({ path:"public/og-vanta-edition.jpg", quality:91, type:"jpeg" });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
