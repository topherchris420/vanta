// Real browser validation against a locally served static export.
// Requires an existing Playwright runner and a WebGL-capable Chromium.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { collection } = require("../lib/studio/collectorCabinet");
const base = new URL(process.argv[2] || "http://127.0.0.1:4173");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use a local export.");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    for (const fallback of [false, true]) {
      const context = await browser.newContext({ viewport: fallback ? { width: 390, height: 844 } : { width: 1120, height: 780 }, reducedMotion: "reduce" });
      const unexpected = [], errors = [];
      try {
        await context.route("**/*", async route => {
          if (new URL(route.request().url()).origin !== base.origin || !["GET", "HEAD"].includes(route.request().method())) {
            unexpected.push(route.request().url()); return route.abort();
          }
          return route.continue();
        });
        if (fallback) await context.addInitScript(() => {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            return type.includes("webgl") ? null : get.call(this, type, ...args);
          };
        });
        const page = await context.newPage();
        page.on("pageerror", e => errors.push(e.message));
        page.setDefaultTimeout(90000);
        await page.goto(new URL("/studio?inspect&tier=low", base).href, { waitUntil: "domcontentloaded" });
        await page.getByRole("button", { name: "Enter the Studio", exact: true }).click();
        if (!fallback) {
          await page.waitForFunction(() => document.querySelector("[data-studio-root]")?.dataset.webgl === "active" && window.__vantaStudio?.mode === "walk", null, { timeout: 180000 });
          await page.getByRole("button", { name: "Index", exact: true }).click();
        } else {
          await page.locator('[data-studio-root][data-webgl="fallback"]').waitFor();
        }
        const index = page.locator("#studio-index");
        const library = index.getByRole("heading", { name: /The Library/ }).locator("..");
        const cabinet = library.getByRole("button", { name: collection.verb });
        await cabinet.click();
        const panel = page.locator('aside[data-kind="collector-cabinet"]');
        await panel.getByRole("heading", { name: collection.title, exact: true }).waitFor();
        const link = panel.getByRole("link", { name: /View the collection on Courtyard/ });
        assert.equal(await link.getAttribute("href"), collection.href);
        assert.equal(await link.getAttribute("target"), "_blank");
        assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
        assert.ok(await link.evaluate(a => {
          const r = a.getBoundingClientRect();
          const body = a.closest("aside").querySelector('[class*="panelBody"]');
          const b = body.getBoundingClientRect();
          return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.bottom <= innerHeight;
        }), "collection link is in view without scrolling");
        assert.ok(await panel.getByText(/folio in the Library is symbolic/).isVisible());
        assert.equal(await panel.getByRole("heading", { name: collection.caption }).count(), 1);
        if (!fallback) await page.waitForFunction(() => window.__vantaStudio?.mode === "focus", null, { timeout: 120000 });
        if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/cabinet-${fallback ? "mobile-text" : "desktop"}.png` });
        const catalogue = panel.getByRole("region", { name: "Collection catalogue" });
        assert.equal(await catalogue.getByRole("listitem").count(), 11);
        assert.ok(await catalogue.getByText("$5,184.10", { exact: true }).isVisible());
        assert.equal(await catalogue.locator("img").count(), 0);
        const curator = catalogue.getByRole("link", { name: /Read the museum’s story/ });
        assert.equal(await curator.getAttribute("href"), "https://www.vangoghmuseum.nl/en/about/collaborate/van-gogh-museum-brand-licenses/a-z/pokemon-x-van-gogh-museum");
        assert.equal(await curator.getAttribute("target"), "_blank");
        assert.equal(await curator.getAttribute("rel"), "noopener noreferrer");
        await catalogue.getByRole("heading", { name: "Electrode", exact: true }).scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.equal(await catalogue.locator("img, iframe").count(), 0);
        // Do not navigate the external collection in a synthetic test.
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
        assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
        console.log(`Collector cabinet passed: ${fallback ? "mobile text fallback" : "3D desktop focus"}, direct link, 11 cards, museum link, no external network, Escape.`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
