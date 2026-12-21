// A real two-player rehearsal against a locally served static export. No uploads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { promises: fsp } = fs;
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { readWave, SIZE } = require("../../lib/autopoiesis/difference");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = path.resolve(process.argv[2] || "out");
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".webp": "image/webp", ".wav": "audio/wav", ".svg": "image/svg+xml" };

async function main() {
  await fsp.access(path.join(base, "autopoiesis.html"));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    let file = path.join(base, decodeURIComponent(url.pathname));
    if (!path.extname(file)) file += ".html";
    if (!file.startsWith(base + path.sep)) return res.writeHead(404).end();
    try {
      const info = await fsp.stat(file);
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "Content-Length": info.size });
      fs.createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "study-x-handoff-"));
  const unexpected = [];
  const errors = [];
  let browser;
  async function player(viewport) {
    const context = await browser.newContext({ viewport, acceptDownloads: true,
      reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(() => {
      window.testPermissionAttempts = 0;
      for (const method of ["getUserMedia", "getDisplayMedia"]) {
        if (navigator.mediaDevices) navigator.mediaDevices[method] = () => {
          window.testPermissionAttempts++;
          return Promise.reject(new Error("Media access is not part of a WAV handoff"));
        };
      }
    });
    await context.route("**/*", async route => {
      const req = route.request();
      if (!req.url().startsWith(origin + "/") || !["GET", "HEAD"].includes(req.method())) {
        unexpected.push(`${req.method()} ${req.url()}`);
        return route.abort();
      }
      await route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(origin + "/autopoiesis#x", { waitUntil: "domcontentloaded" });
    const study = page.getByRole("region", { name: "The Fifth String", exact: true });
    await study.getByRole("button", { name: "Draw a part", exact: true }).waitFor();
    return { context, page, study };
  }
  async function draw({ page, study }, height) {
    await study.getByRole("button", { name: "Draw a part", exact: true }).click();
    const canvas = study.locator("canvas");
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert(box);
    await page.mouse.move(box.x + box.width * 0.03, box.y + box.height * height);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * (height + 0.07), { steps: 10 });
    await page.mouse.up();
    await study.getByRole("button", { name: "Finish line", exact: true }).click();
    await study.getByRole("button", { name: "Erase line", exact: true }).waitFor();
  }
  async function save({page, study}, stem) {
    await study.getByRole("button", { name: "Listen", exact: true }).click();
    await study.getByRole("button", { name: "Pause", exact: true }).waitFor();
    await page.waitForFunction(() => Number(document.querySelector(
      "section[aria-label='The Fifth String'] progress")?.value) >= 22, undefined, { timeout: 55000 });
    await study.getByRole("button", { name: "Pause", exact: true }).click();
    const saving = page.waitForEvent("download");
    await study.getByRole("button", { name: /Save WAV to share/ }).click();
    const take = await saving;
    assert.match(take.suggestedFilename(), /\.wav$/);
    await study.getByRole("status").filter({ hasText: /original stereo WAV as a file/ }).waitFor();
    const target = path.join(dir, stem + ".wav");
    await take.saveAs(target);
    const wav = readWave(await fsp.readFile(target));
    assert.equal(wav.pages.length, 2);
    assert(wav.count > SIZE && wav.count < 2 * SIZE);
    return { target, wav };
  }
  async function open({ page, study }, input) {
    const choosing = page.waitForEvent("filechooser");
    await study.getByRole("button", { name: "Open WAV or picture", exact: true }).click();
    await (await choosing).setFiles(input);
  }
  try {
    browser = await chromium.launch({ headless: true,
      executablePath: process.env.STUDY_X_CHROME || undefined });
    const a = await player({ width: 1160, height: 920 });
    await a.study.getByRole("button", { name: /^Page 2,/ }).click();
    await draw(a, 0.29);
    const first = await save(a, "first");
    assert.equal(await a.page.evaluate(() => window.testPermissionAttempts), 0);
    await a.context.close();

    const b = await player({ width: 420, height: 900 });
    await open(b, first.target);
    await b.study.getByRole("status").filter({ hasText: /Page II holds the end.*Draw a part/ }).waitFor();
    assert.equal(await b.study.getByRole("button", { name: /^Page 2,/ }).getAttribute("aria-pressed"), "true");
    await open(b, {name: "wrong.wav", mimeType:"audio/wav", buffer:Buffer.alloc(64)});
    await b.study.getByRole("status").filter({ hasText: /Choose a saved stereo WAV/ }).waitFor();
    assert.equal(await b.study.getByRole("button", { name: /^Page 2,/ }).getAttribute("aria-pressed"), "true");
    await draw(b, 0.72);
    const answer = await save(b, "answer");
    assert(first.wav.pages[1].some((x, i) => Math.abs(x - answer.wav.pages[1][i]) > 0.03));
    assert.equal(await b.page.evaluate(() => window.testPermissionAttempts), 0);
    assert.deepEqual(unexpected, [], "The round trip must stay on local read-only assets");
    assert.deepEqual(errors, [], "No uncaught browser errors");
    console.log(`Study X WAV handoff passed: ${first.wav.count} → ${answer.wav.count} recovered columns across two fresh contexts.`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
    await fsp.rm(dir, { recursive: true, force: true });
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
