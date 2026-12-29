const assert = require("node:assert/strict");
const { experiments } = require("../data/experiments");
const { chromium } = require("playwright");
const base = (process.argv[2] || "http://127.0.0.1:8012").replace(/\/$/, "");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    for (const config of [
      { name:"mobile", viewport:{width:390,height:844}, isMobile:true, hasTouch:true },
      { name:"desktop reduced motion", viewport:{width:1440,height:900}, reducedMotion:"reduce" },
      { name:"desktop", viewport:{width:1440,height:900} },
    ]) {
      const { name, ...options } = config;
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.audioContextsCreated = 0;
        const Real = window.AudioContext;
        if (Real) window.AudioContext = class extends Real {
          constructor(...args) { super(...args); window.audioContextsCreated++; }
        };
      });
      const gasRequests = [];
      page.on("request", request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith("/effekseer/")) gasRequests.push(path);
      });
      await page.goto(base);
      // WhenNear mounts the archive at the research gateway, below the fold.
      const gateway = page.locator('[aria-labelledby="research-gateway-title"]');
      await gateway.locator("[data-webgl]").first().scrollIntoViewIfNeeded();
      const archive = page.locator('[data-model]').first();
      await archive.waitFor({state:"visible"});
      await archive.scrollIntoViewIfNeeded();
      const box = await archive.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= options.viewport.height, name+": archive fits in view after scrolling");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name+": no page overflow");
      assert.equal(await page.evaluate(() => window.audioContextsCreated),0,name+": silent by default");
      if (name === "desktop") {
        // Effekseer loads the two effects only after its silent context init.
        await page.waitForFunction(() => performance.getEntriesByType("resource")
          .some(entry => entry.name.endsWith("/effekseer/flare.efkefc")));
      } else {
        for (const n of [1,2,3]) {
          const target = page.locator('[aria-label^="Index model "][aria-pressed]').nth(n);
          await target.focus();
          await page.keyboard.press("Enter");
          assert.equal(await target.getAttribute("aria-pressed"),"true");
          assert.equal(await archive.getAttribute("data-model"),String(n));
          await page.waitForFunction((n) => {
            const surface = document.querySelector('[data-model="' + n + '"]');
            return surface && getComputedStyle(surface).backgroundImage.includes(`event-horizon-${n}.webp`);
          }, n, { timeout: 4000 });
          assert.ok((await page.request.get(`${base}/event-horizon-${n}.webp`)).ok());
          assert.equal(await archive.locator("canvas").count(),0);
        }
        assert.deepEqual(gasRequests, [], name+": no gas downloads");
      }
      assert.equal(await page.evaluate(() => window.audioContextsCreated), 0, name+": silent after init");
      if (name !== "mobile") {
        const rail = page.getByRole("navigation",{name:"Signal channels"});
        await rail.locator('a[href="#top"]').focus();
        await page.keyboard.press("ArrowRight");
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")),"#signal-writing");
      }
      assert.equal(await page.getByRole("navigation",{name:"Interactive experiments"}).locator("a:has(svg)").count(),experiments.length);
      if (process.env.CAPTURE_DIR) {
        await page.evaluate(() => document.activeElement.blur());
        await page.evaluate(() => window.scrollTo(0,0));
        await page.screenshot({ path:`${process.env.CAPTURE_DIR}/home-${name.replaceAll(" ","-")}.png` });
      }
      await page.goto(base+"/research");
      // The chart is visible in the static HTML before it handles input.
      // The record buttons become enabled when the session is ready.
      await page.locator('article button[aria-label^="Save "]:enabled').first().waitFor({ state: "attached" });
      if (name==="mobile") {
        const map = page.getByRole("button",{name:"Connection map", exact:true});
        if (await map.isVisible()) await map.click();
      }
      const select = page.getByLabel("Center a node");
      await select.waitFor({state:"visible"});
      const nextId = await select.locator("option").nth(1).getAttribute("value");
      await select.selectOption(nextId);
      assert.equal(await select.locator("option").first().getAttribute("value"),nextId);
      if (process.env.CAPTURE_DIR && name==="desktop") await page.screenshot({path:`${process.env.CAPTURE_DIR}/atlas.png`});
      await page.getByRole("button",{name:"Open node details"}).click();
      await page.waitForFunction(() => new URL(location.href).searchParams.has("node"));
      assert.deepEqual(errors,[],name+": no browser errors");
      await context.close();
      console.log("verified",name);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
