// Offline press. Use Playwright on the build machine only. The five published
// impressions are ordinary WebPs so browsers on every platform see one pull.
const { chromium } = require("playwright");
const path = require("node:path"), fs = require("node:fs");
const dest = path.resolve(__dirname, "../../public/autopoiesis");
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const tab = await browser.newPage({ viewport: { width: 690, height: 690 } });
    await tab.setContent('<style>body{margin:0}canvas{width:100%;display:block}</style><canvas></canvas>');
    await tab.addScriptTag({content:"{ const module = {};\n" +
      fs.readFileSync(path.resolve(__dirname,"blocks.js"),"utf8") +
      "\nwindow.press = module.exports.print; }"});
    fs.mkdirSync(dest,{recursive:true});
    for (let i=0;i<5;i++) {
      const content = await tab.evaluate(i => {
        const c = document.querySelector("canvas");
        window.press(c,i);
        return c.toDataURL("image/webp",0.835).split(",")[1];
      }, i);
      const b = Buffer.from(content,"base64");
      fs.writeFileSync(path.join(dest,"string-"+(i+1)+".webp"),b);
      console.log(i+1,b.length);
      if (process.argv[2]) await tab.screenshot({path:path.resolve(process.argv[2],"string-"+(i+1)+".png")});
    }
  } finally { await browser.close(); }
}
main().catch(err=>{ console.error(err); process.exitCode = 1; });
