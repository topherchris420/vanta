// The studio computer's 1912 code in a real browser: A Name in October
// opens at the boat deck whatever the browser can draw. Run against
// the static build with playwright-core installed outside the site:
// CHROMIUM_PATH=/path/to/chrome node scripts/studioRecordingChecks.js http://localhost:3000 [out-dir]
//
// Headless Chromium's only WebGPU adapter is a software one, which the
// studio opens in WebGL by design. The visits that need a hardware adapter hide
// that one fact (isFallbackAdapter); the engine then runs for real. The
// studio's own room is left undrawn (no WebGL in the top page), so the
// software GPU works on the game alone. The visits run side by side.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const out = process.argv[3] || "studio-recording-checks";
const WAIT = Number(process.env.RECORDING_WAIT || 240000);
fs.mkdirSync(out, { recursive: true });

const WEBGL = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const WEBGPU = [...WEBGL, "--enable-unsafe-webgpu", "--enable-features=Vulkan"];

const passForHardware = () => {
  for (const type of [window.GPUAdapterInfo, window.GPUAdapter]) {
    if (type && "isFallbackAdapter" in type.prototype) Object.defineProperty(type.prototype, "isFallbackAdapter", { get: () => false });
  }
  window.__obscuraReadback = true;
};
const refuseDevice = () => {
  GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error("refused for the check"));
};
// Longer than the desktop waits before it opens the deck (chooseSource).
const slowAdapter = () => {
  const real = GPU.prototype.requestAdapter;
  GPU.prototype.requestAdapter = async function requestAdapter(...rest) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    return real.apply(this, rest);
  };
};
const undrawnRoom = () => {
  if (window !== window.top) return;
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) {
    return /webgl/.test(kind) ? null : real.call(this, kind, ...rest);
  };
};

async function visit(name, { args, scripts = [] }, play) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.setDefaultTimeout(WAIT);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const script of [undrawnRoom, ...scripts]) await page.addInitScript(script);
    await page.goto(`${base}/studio`, { waitUntil: "domcontentloaded" });
    await page.locator('[data-studio-root][data-webgl="fallback"]').waitFor();
    await page.getByRole("button", { name: "Enter the Studio" }).click();
    await page.getByRole("button", { name: "Index", exact: true }).click();
    // The letter is the accessible in-world clue to the existing signal.
    await page.locator("#studio-index").getByRole("button", { name: "Read the Titanic letter", exact: true }).click();
    const letter = page.locator('[data-kind="titanic-letter"]');
    await letter.getByRole("heading", { name: "A signal from 1912" }).waitFor();
    await letter.getByRole("img", { name: /April 10th 1912/ }).waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-kind="titanic-letter"] img');
      return image?.complete && image.naturalWidth === 1354 && image.naturalHeight === 1162;
    });
    await letter.getByRole("button", { name: "Go to the computer" }).click();
    const terminal = page.locator("#terminal-input");
    const dialog = page.getByRole("dialog", { name: "A Name in October" });
    const steps = {
      page,
      terminal,
      dialog,
      // Typed, not submitted: four digits are enough.
      enter: async () => {
        await terminal.click();
        await terminal.pressSequentially("1912");
        await dialog.waitFor();
      },
      opens: (src) => dialog.locator(`iframe[src="${src}"]`).waitFor(),
      game: page.frameLocator('iframe[title="A Name in October"]'),
      // The studio's own way back goes once the game says it is ready.
      ready: () => dialog.getByRole("button", { name: "Return to terminal" }).waitFor({ state: "detached" }),
      picture: (label) => page.screenshot({ path: path.join(out, `${label}.jpg`), type: "jpeg", quality: 82 }),
      back: async () => {
        await dialog.waitFor({ state: "detached" });
        await page.waitForFunction(() => document.activeElement?.id === "terminal-input");
      },
    };
    await play(steps);
    assert.deepEqual(errors, [], "no page errors");
    console.log(`ok ${name}`);
  } catch (error) {
    await page.screenshot({ path: path.join(out, `failed-${name.replace(/\W+/g, "-")}.jpg`), type: "jpeg" }).catch(() => {});
    throw new Error(`${name}: ${error.message}\npage errors: ${errors.join("; ") || "none"}`);
  } finally {
    await browser.close();
  }
}

const visits = {
  webgpu: () =>
    visit("WebGPU opens the game in Obscura, and Leave returns to the terminal", { args: WEBGPU, scripts: [passForHardware] }, async (s) => {
      await s.enter();
      await s.opens("/boat-deck");
      await s.ready();
      await s.game.getByRole("button", { name: /CROSS TO 1912/ }).waitFor();
      await s.picture("obscura-title");
      await s.game.getByRole("button", { name: "Leave the game" }).click();
      await s.back();
      await s.enter();
      await s.game.getByRole("button", { name: /CROSS TO 1912/ }).click();
      await s.game.locator('[data-deck][data-phase="ready"][data-engine="obscura"]').waitFor();
      await s.game.getByRole("button", { name: "Leave the game" }).waitFor();
      await s.picture("obscura-brief");
      // Home from the crossing, the sixth note joins the five on the desktop.
      const notes = s.page.getByText("G3 · C4 · E4 · G4 · C5");
      assert.doesNotMatch(await notes.innerText(), /D5/);
      await s.page.frames().find((frame) => frame.url().endsWith("/boat-deck")).evaluate(() => window.__boatDeck.skipTo("return", 0));
      await s.game.getByRole("button", { name: "PLAY AGAIN" }).waitFor();
      await s.game.getByRole("button", { name: "Leave the game" }).click();
      await s.back();
      assert.match(await notes.innerText(), /C5 · D5/);
    }),
  slow: () =>
    visit("a graphics card slow to answer still opens the game in Obscura", { args: WEBGPU, scripts: [passForHardware, slowAdapter] }, async (s) => {
      await s.enter();
      await s.opens("/boat-deck");
      await s.game.getByRole("button", { name: /CROSS TO 1912/ }).click();
      await s.game.locator('[data-deck][data-phase="ready"][data-engine="obscura"]').waitFor();
    }),
  none: () =>
    visit("no WebGPU opens the same game in WebGL", { args: WEBGL, scripts: [() => delete Navigator.prototype.gpu] }, async (s) => {
      await s.enter();
      await s.opens("/boat-deck?engine=webgl");
      await s.ready();
      await s.game.getByRole("button", { name: /CROSS TO 1912/ }).click();
      await s.game.locator('[data-deck][data-phase="ready"][data-engine="webgl"]').waitFor();
      await s.picture("webgl-brief");
      await s.game.getByRole("button", { name: "Leave the game" }).click();
      await s.back();
    }),
  software: () =>
    visit("a software adapter opens the same game in WebGL", { args: WEBGPU }, async (s) => {
      assert.equal(await s.page.evaluate(async () => (await navigator.gpu.requestAdapter()).info.isFallbackAdapter), true, "the adapter is a software one");
      await s.enter();
      await s.opens("/boat-deck?engine=webgl");
    }),
  refused: () =>
    visit("a refused device: the game goes on in WebGL where it is", { args: WEBGPU, scripts: [passForHardware, refuseDevice] }, async (s) => {
      await s.enter();
      await s.opens("/boat-deck");
      await s.game.getByRole("button", { name: /CROSS TO 1912/ }).click();
      await s.game.locator('[data-deck][data-phase="ready"][data-engine="webgl"]').waitFor();
      await s.opens("/boat-deck");
    }),
};

(async () => {
  const only = process.env.RECORDING_ONLY;
  const chosen = Object.entries(visits).filter(([name]) => !only || name === only);
  const results = await Promise.allSettled(chosen.map(([, run]) => run()));
  for (const { reason } of results) if (reason) console.error(`FAILED ${reason.message}`);
  process.exit(results.some(({ status }) => status === "rejected") ? 1 : 0);
})();
