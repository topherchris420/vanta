// Optional integration check for the file edition. All images stay in
// browser memory, including the card used to test the image reader.
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");

async function check() {
  if (!process.argv[2]) throw Error("Give the standalone HTML path");
  const url = pathToFileURL(path.resolve(process.argv[2])).href;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--mute-audio"],
  });
  const errors = [], external = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route(/^https?:/, (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(18000);
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.starts = [];
      AudioBufferSourceNode.prototype.start = function (when, ...args) {
        window.starts.push(when);
        return start.call(this, when, ...args);
      };
    });
    await page.goto(url);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const labels = () => page.locator('button[aria-label^="Fold "]')
      .evaluateAll((list) => list.map((e) => e.getAttribute("aria-label")));
    const rests = (names) => names.filter((n) => n.includes("Rest.")).length;
    const snapshot = () => page.locator('canvas[aria-label][width="1800"]:visible')
      .evaluate((el) => el.toDataURL("image/png").split(",")[1]);
    const fits = async () => assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth - innerWidth), 0);
    await button("Make a duet").waitFor();
    await fits();
    assert.deepEqual(await page.evaluate(() => window.starts), []);
    await button("Make a duet").click();
    assert.ok(await page.getByLabel("Hear both sides").isChecked());
    const start = await labels();
    assert.equal(rests(start), 5);
    await button("Turn over").click();
    assert.equal(rests(await labels()), 5);
    const second = await snapshot();
    await button("Turn over").click();

    async function lend() {
      await page.getByText("Lend the gaps to VIII", { exact: true }).click();
      await button("Take 5 gaps to VIII →").click();
      await page.getByRole("slider", { name: "Distance between voices" }).waitFor();
    }
    await lend();
    await page.getByText("Return with the gaps intact").click();
    await button("Turn over").waitFor();
    assert.deepEqual(await labels(), start);
    await lend();
    await fits();
    await button("Listen").click();
    await page.waitForFunction(() => document.querySelector("progress")?.value >= 3);
    await button("Pause").click();
    await button("Carry this ink back to IX →").click();
    await button("Turn over").waitFor();
    const after = await labels();
    assert.ok(rests(after) < 5);
    start.forEach((n, i) => { if (!n.includes("Rest.")) assert.equal(after[i], n); });
    await button("Turn over").click();
    const unaltered = second === await snapshot();
    assert.ok(unaltered, "Second card changed in transit");

    await button("Reset study").click();
    // Re-encode the canvas as a fresh PNG. Only visible pixels travel.
    await page.getByLabel("Open a score or picture").setInputFiles({
      name: "anonymous.png", mimeType: "image/png", buffer: Buffer.from(second, "base64"),
    });
    await page.getByText("Image read locally.", { exact: false }).waitFor();
    assert.equal(rests(await labels()), 5);
    await page.setViewportSize({ width: 320, height: 700 });
    await fits();
    await button("Reset study").click();
    await button("Make a duet").waitFor();
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log("Exchange verified. Returned", 5 - rests(after), "folds. B unchanged. No network requests.");
  } finally {
    await browser.close();
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
