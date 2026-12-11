/**
 * Run against a production export: node scripts/studioEntryChecks.js <base-url>
 * Requires Playwright (or playwright-core) and a Chromium with WebGL support.
 * CHROMIUM_PATH can name a local headless shell.
 */
const assert = require("node:assert/strict");

const load = (name) => {
  try { return require(name); } catch { return null; }
};
const { chromium } = load("playwright-core") || load("playwright") || {};
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 980, height: 670 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const studio = `${base}/studio`;
    const html = await (await page.request.get(studio)).text();
    const entryScripts = new Set([...html.matchAll(/<script[^>]*src="([^"]+\.js)"/g)].map((match) => match[1]));
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    const queued = [];
    await page.route("**/_next/static/chunks/**.js", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (!entryScripts.has(path)) {
        queued.push(path);
        await hold;
      }
      await route.continue().catch(() => {});
    });

    await page.goto(`${studio}?inspect`, { waitUntil: "domcontentloaded" });
    const entry = page.getByRole("button", { name: "Enter the Studio" });
    const opening = page.getByText("Opening the studio…", { exact: true });
    await entry.waitFor();
    // React hydration and the 3D chunk are separate: retry the same choice
    // until the hydrated button receives it, without releasing WebGL.
    const clickBy = Date.now() + 9000;
    while (!(await opening.isVisible()) && Date.now() < clickBy) {
      await entry.click();
      await page.waitForTimeout(150);
    }
    await opening.waitFor({ timeout: 1500 });
    const root = page.locator("[data-studio-root]");
    assert.equal(await root.getAttribute("data-webgl"), "pending");
    assert.equal(await root.getAttribute("data-phase"), "intro");
    assert.match(await root.evaluate(el => getComputedStyle(el).backgroundImage), /studio\/opening\.webp/);
    assert.ok(queued.length > 0, "at least one lazy 3D script is deliberately held");
    release();

    await page.waitForFunction(() => window.__vantaStudio?.mode === "walk", null, { timeout: 60000 });
    await page.evaluate(() => window.__vantaStudio.setTier("low"));
    assert.equal(await root.getAttribute("data-phase"), "studio");
    const pose = () => page.evaluate(() => window.__vantaStudio.getPose());
    const before = await pose();
    const indexButton = page.getByRole("button", { name: "Index", exact: true });
    await indexButton.click();
    await page.waitForFunction(() => document.activeElement?.id === "studio-index");
    await page.keyboard.down("ArrowDown");
    await page.waitForTimeout(2000);
    await page.keyboard.up("ArrowDown");
    assert.equal((await pose()).z, before.z, "reading the index does not move the visitor");
    assert.ok(await page.locator("#studio-index").evaluate((element) => element.scrollTop > 0));

    await page.keyboard.press("Escape");
    assert.equal(await indexButton.getAttribute("aria-pressed"), "false");
    assert.ok(await indexButton.evaluate((button) => button === document.activeElement));
    await page.keyboard.down("KeyW");
    await page.waitForFunction((z) => window.__vantaStudio.getPose().z < z - 0.25, before.z, { timeout: 30000 });
    await page.keyboard.up("KeyW");
    assert.deepEqual(errors, []);
    console.log("ok studio cold entry, index scroll and focus, return to walking");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
