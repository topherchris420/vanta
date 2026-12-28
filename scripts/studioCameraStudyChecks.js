// Private or CI browser regression against a locally served static export.
// Requires the existing Playwright test runner and a WebGL-capable Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const study = require('../lib/studio/cameraStudy');
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173');
if (base.hostname !== 'localhost' && base.hostname !== '127.0.0.1') throw new Error('Use a local export.');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1040, height: 720 }, reducedMotion: 'reduce', acceptDownloads: true });
    const unexpected = [];
    const errors = [];
    await ctx.route('**/*', async route => {
      if (new URL(route.request().url()).origin !== base.origin || !['GET', 'HEAD'].includes(route.request().method())) {
        unexpected.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(90000);
    await page.goto(new URL('/studio?inspect&tier=low', base).href, { waitUntil: 'domcontentloaded' });
    const enter = page.getByRole('button', { name: 'Enter the Studio', exact: true });
    await enter.click();
    await page.waitForFunction(() => document.querySelector('[data-studio-root]')?.dataset.webgl === 'active' && window.__vantaStudio?.mode === 'walk', null, { timeout: 180000 });
    await page.keyboard.press('c');
    const panel = page.getByRole('region', { name: 'Camera', exact: true });
    console.log('Entered studio; opening Camera');
    await panel.waitFor();
    const lens = panel.getByLabel('Lens');
    await panel.getByText('Camera study', { exact: true }).click();
    const include = panel.getByLabel('Include settings in the PNG');
    const input = panel.locator('input[type=file]');
    const shutter = panel.getByRole('button', { name: 'Save photograph', exact: true });
    const file = async () => fs.readFileSync(await (await page.waitForEvent('download')).path());
    assert.equal(await include.isChecked(), false);
    const plainShot = file(); await shutter.click(); const plain = await plainShot;
    assert.throws(() => study.readStudy(plain), /no camera study/);
    console.log('Default photograph is ordinary PNG');
    await lens.selectOption('85');
    await panel.getByLabel(/^Exposure/).press('End');
    await include.check();
    // Delay the PNG delivery, not the actual shutter. A later control change
    // must not alter the metadata already frozen for the photograph.
    await page.evaluate(() => {
      const scene = window.__vantaStudio;
      const photograph = scene.photograph.bind(scene);
      scene.photograph = async () => {
        const blob = await photograph();
        return new Promise(resolve => { window.releaseCameraStudy = () => resolve(blob); });
      };
    });
    const markedShot = file(); await shutter.click();
    await page.waitForFunction(() => typeof window.releaseCameraStudy === 'function');
    await lens.selectOption('24');
    await panel.getByLabel(/^Exposure/).press('Home');
    await page.evaluate(() => window.releaseCameraStudy());
    const marked = await markedShot;
    const captured = study.readStudy(marked);
    assert.equal(captured.focalLength, 85); assert.equal(captured.exposure, 3);
    console.log('Frozen shutter metadata verified');
    assert.equal(await lens.inputValue(), '24');
    await input.setInputFiles({ name: 'ordinary.png', mimeType: 'image/png', buffer: plain });
    await panel.getByRole('status').filter({ hasText: 'no camera study' }).waitFor();
    assert.equal(await lens.inputValue(), '24');
    await input.setInputFiles({ name: 'study.png', mimeType: 'image/png', buffer: marked });
    await panel.getByRole('button', { name: 'Apply settings' }).waitFor();
    assert.equal(await lens.inputValue(), '24');
    await panel.getByRole('button', { name: 'Dismiss study' }).click();
    assert.equal(await lens.inputValue(), '24');
    await input.setInputFiles({ name: 'study.png', mimeType: 'image/png', buffer: marked });
    await panel.getByRole('button', { name: 'Apply settings' }).click();
    assert.equal(await lens.inputValue(), '85');
    assert.equal(await panel.getByLabel(/^Exposure/).inputValue(), '3');
    // An open-aperture study remains preview-only on standard graphics.
    const ultra = study.stampStudy(plain, { ...captured, fStop: 2.8 });
    await input.setInputFiles({ name: 'ultra.png', mimeType: 'image/png', buffer: Buffer.from(ultra) });
    await panel.getByText(/Open aperture requires Ultra/).waitFor();
    assert.equal(await panel.getByRole('button', { name: 'Apply settings' }).isEnabled(), false);
    assert.equal(await lens.inputValue(), '85');
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    console.log('Camera study browser passed: default PNG, delayed shutter, local preview, dismiss/apply, lower-tier refusal, no external requests.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
