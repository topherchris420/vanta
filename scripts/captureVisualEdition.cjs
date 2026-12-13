// Optional capture tooling; install esbuild and Playwright outside the app bundle.
const fs = require("node:fs");
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const bundle = buildSync({
  stdin: { resolveDir: process.cwd(), contents: `
    import { WebGLRenderer, SRGBColorSpace } from 'three';
    import { createEventHorizonArchive } from './lib/eventHorizonArchive';
    import models from './lib/displayPedestalModels.json';
    import signal from './lib/signalExperience';
    const renderer = new WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setSize(960,720);
    renderer.outputColorSpace = SRGBColorSpace;
    window.renderArchive = (index) => {
      const archive = createEventHorizonArchive({ detail: signal.ARCHIVE_DETAIL.full, model: models[index] });
      archive.resize(960,720);
      archive.settle(9.4);
      renderer.render(archive.scene, archive.camera);
      const still = renderer.domElement.toDataURL("image/webp", .90);
      archive.dispose();
      return still;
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
    await page.setContent("<!doctype html><html lang=en><title>Vanta artwork export</title><body></body>");
    await page.addScriptTag({ content: bundle });
    for (const index of [0,1,2,3]) {
      const data = await page.evaluate(index => window.renderArchive(index), index);
      fs.writeFileSync(`public/event-horizon${index ? "-" + index : ""}.webp`, Buffer.from(data.split(",")[1], "base64"));
    }
    const still = fs.readFileSync("public/event-horizon.webp").toString("base64");
    await page.setContent(`<!doctype html><html lang=en><title>Five notes. One chord.</title><style>
      *{box-sizing:border-box}body{margin:0;background:#090e0e;color:#f7f8ef}
      img{position:absolute;right:-30px;top:0;width:790px;height:630px;object-fit:contain;mask-image:radial-gradient(ellipse,#000 39%, transparent 76%)}
      main{isolation:isolate;position:relative;padding:65px;display:grid;align-content:center;height:630px}
      h1{max-width:650px;font:700 108px/.94 Georgia;margin:34px 0;letter-spacing:-.075em}
      em{color:#f4d3a2;font-weight:400}p{font:600 18px/1.3 monospace;letter-spacing:.19em;text-transform:uppercase;color:#a8eecf}
      footer{font:500 17px/1.3 sans-serif;color:#cedcd6}
    </style><img alt="" src="data:image/webp;base64,${still}"><main><p>Vanta / Christopher Woodyard</p>
    <h1>Five notes.<br><em>One chord.</em></h1><footer>Writing · Instruments · Worlds · Art · Music</footer></main>`);
    await page.screenshot({ path:"public/og-vanta-edition.jpg", quality:91, type:"jpeg" });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
