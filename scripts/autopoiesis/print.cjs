// Optional proof press. Only needed after editing the hand-drawn plate.
// Browser rasterization can vary between versions. The checked-in image is
// the edition performed by the site, and all later readings use its pixels.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const esbuild = require("esbuild");

async function proof() {
  const filename = process.argv[2];
  if (!filename) throw new Error("Give a destination .webp filename");
  const code = esbuild.buildSync({
    stdin: {
      contents: [
        'const { printPlate } = require("./printPlate");',
        'const { readPaper } = require("../../lib/autopoiesis/folds");',
        "window.press = printPlate;",
        "window.inspect = readPaper;",
      ].join("\n"),
      resolveDir: __dirname,
    },
    write: false, bundle: true,
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: code.outputFiles[0].text });
    const { webp, notes } = await page.evaluate(async () => {
      const plate = window.press(document.createElement("canvas"), 1800);
      const url = plate.toDataURL("image/webp", 0.846);
      const image = new Image();
      image.src = url;
      await image.decode();
      const ctx = plate.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const notes = window.inspect(ctx.getImageData(0, 0, plate.width, plate.height));
      return { webp: url.split(",")[1], notes };
    });
    if (notes.some((n) => !n)) throw Error("Unintended rest in the first impression");
    const { pitch } = require("../../lib/autopoiesis/afterYou");
    console.log("Tone row", notes.map(pitch));
    fs.writeFileSync(path.resolve(filename), Buffer.from(webp, "base64"));
  } finally {
    await browser.close();
  }
}

proof().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
