/**
 * Run against a production export: node scripts/altmaBrowserChecks.js <base-url>
 * Requires playwright-core (or playwright) and a local Chromium.
 * Set CHROMIUM_PATH to use an installed binary. With VANTA_EXPORT_DIR set,
 * serve the built files via browser interception instead of a running server.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
function resolvePlaywright() {
  try { return require("playwright-core"); }
  catch { return require("playwright"); }
}
const { chromium } = resolvePlaywright();
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");

async function wireExport(context) {
  if (!process.env.VANTA_EXPORT_DIR) return;
  const root = path.resolve(process.env.VANTA_EXPORT_DIR);
  const origin = new URL(base).origin;
  const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
    ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp",
    ".jpg": "image/jpeg", ".png": "image/png", ".glb": "model/gltf-binary" };
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const pathname = url.pathname === "/" ? "/index.html" :
      path.extname(url.pathname) ? url.pathname : url.pathname + ".html";
    const file = path.resolve(root, "." + decodeURIComponent(pathname));
    if (!file.startsWith(root + path.sep)) return route.fulfill({ status: 404 });
    let body;
    try { body = await fs.readFile(file); }
    catch { return route.fulfill({ status: 404 }); }
    return route.fulfill({ body, contentType: types[path.extname(file)] ?? "application/octet-stream" });
  });
}

async function visiblePlate(page, name) {
  const image = page.getByRole("img", { name });
  await image.waitFor();
  await image.evaluate(element => element.decode());
  assert.equal(await page.getByRole("figure").getByRole("img").count(), 1);
  return image;
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    await wireExport(desktop);
    const page = await desktop.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/altma`, { waitUntil: "domcontentloaded" });
    assert.equal(await page.title(), "Altma: A Dialogue with the Unbecoming | Vanta");
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex");
    await page.getByRole("heading", { level: 1, name: "Altma A Dialogue with the Unbecoming", exact: true }).waitFor();
    assert.equal(new URL(await page.locator('link[rel="canonical"]').getAttribute("href")).pathname, "/altma");
    const reveal = page.getByText("Leave a page unfinished", { exact: true });
    await reveal.waitFor();
    await visiblePlate(page, /^By lamplight/);
    assert.ok(!(await page.getByText("No one reaches for the page.").isVisible()));
    await page.getByRole("link", { name: /Return to the studio/ }).focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), "SUMMARY");
    await page.keyboard.press("Enter");
    await page.getByText("02 / First light", { exact: true }).waitFor();
    assert.ok(await page.getByText("No one reaches for the page.").isVisible());
    const dawn = await visiblePlate(page, /^Christopher and his double/);
    assert.equal(await dawn.evaluate(element => element.getAnimations().length), 0, "reduced motion skips the dawn fade");
    await page.keyboard.press("Enter");
    await page.getByText("01 / Lamplight", { exact: true }).waitFor();
    await visiblePlate(page, /^By lamplight/);

    const mobile = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, javaScriptEnabled: false });
    await wireExport(mobile);
    const phone = await mobile.newPage();
    await phone.goto(`${base}/umbra`, { waitUntil: "commit" });
    await phone.waitForURL("**/altma");
    await visiblePlate(phone, /^By lamplight/);
    await phone.getByText("Leave a page unfinished", { exact: true }).tap();
    await phone.getByText("02 / First light", { exact: true }).waitFor();
    await visiblePlate(phone, /^Christopher and his double/);
    assert.ok(await phone.getByText("No one reaches for the page.").isVisible());
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
    await mobile.close();

    await page.goto(`${base}/studio?inspect`, { waitUntil: "domcontentloaded" });
    const entry = page.getByRole("button", { name: "Enter the Studio" });
    await entry.waitFor({ timeout: 15000 });
    await page.waitForFunction(() => document.querySelector("[data-studio-root]")?.getAttribute("data-webgl") !== "pending", null, { timeout: 25000 }).catch(() => {});
    await entry.click();
    const index = page.getByRole("button", { name: "Index", exact: true });
    const listing = page.getByRole("heading", { name: "Studio index" });
    const visible = await Promise.race([
      index.waitFor({ timeout: 60000 }).then(() => "index"),
      listing.waitFor({ timeout: 60000 }).then(() => "listing"),
    ]);
    if (visible === "index" && !(await listing.isVisible())) await index.click();
    const roomIndex = page.locator("#studio-index");
    assert.equal(await roomIndex.getByRole("button", { name: /north window/i }).count(), 0);
    await roomIndex.getByRole("button", { name: "Approach the Event Horizon Archive" }).press("Enter");
    await page.getByRole("button", { name: "A light in the north window" }).press("Enter");
    await page.getByRole("heading", { name: "The north window" }).waitFor();
    await page.getByRole("link", { name: "Stay until first light" }).click();
    await page.waitForURL("**/altma");
    assert.deepEqual(errors, []);
    console.log("Keyboard and reduced motion, script-free phone touch, and studio-window handoff passed.");
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
