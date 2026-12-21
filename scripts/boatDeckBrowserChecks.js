// The boat deck (/boat-deck) in a real browser. Run against the static
// build (`npm run build && npm start`) with Playwright installed outside the
// site:
// CHROMIUM_PATH=/path/to/chrome node scripts/boatDeckBrowserChecks.js http://localhost:3000 [out-dir]
//
// Headless Chromium runs WebGPU on SwiftShader, on the CPU, and cannot
// present a WebGPU canvas, so the page reads each frame back into a 2D
// canvas (window.__obscuraReadback). The pictures are the engine's; the
// frame times are a software GPU's and say nothing about a real one, except
// how the cost divides between passes.
//
// For a desktop and a phone viewport it opens the deck, walks, and takes
// pictures from set places once the probes and the exposure have had frames
// to settle. Then it plays the crossing (/boat-deck?run): the brief, the
// deck with its clock, the valve held shut, the lost card and a rewind, the
// letter, the hymn and the lab's 1-6-1-2. It writes PNGs and summary.json
// to the out directory. Last, from the title: the logbook, the ship survey
// (two stations, browsed by key and by button) and back, then the crossing
// begun from the title. BOAT_DECK_ONLY=walk, =run or =survey checks one.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = process.argv[2] || "http://localhost:3000";
const out = process.argv[3] || "boat-deck-checks";
fs.mkdirSync(out, { recursive: true });

// Frames each view is given before its picture: enough for the probe volume
// (every probe each frame in checks), the exposure and the anti-aliasing.
const FRAMES = Number(process.env.BOAT_DECK_FRAMES || 6);
const ONLY = process.env.BOAT_DECK_ONLY || "";
// How long any one wait may last (a software GPU draws a frame in seconds).
const WAIT = Number(process.env.BOAT_DECK_WAIT || 600000);

const VIEWS = [
  { name: "port-boats", x: 2.3, z: -58, yaw: 0, pitch: 0.02 },
  { name: "sky", x: 2.3, z: -58, yaw: -1.2, pitch: 0.95 },
  { name: "rail-sea", x: 1.0, z: -30, yaw: 1.2, pitch: -0.35 },
  { name: "starboard-aft", x: 26.0, z: -100, yaw: Math.PI, pitch: 0.0 },
  { name: "grand-entrance", x: 5.0, z: -104, yaw: -1.35, pitch: 0.12 },
  { name: "funnel-smoke", x: 2.3, z: -40, yaw: Math.PI - 0.35, pitch: 0.5 },
  { name: "wake-astern", x: 1.0, z: -4, yaw: Math.PI - 0.5, pitch: -0.28 },
];

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, views: VIEWS },
  { name: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, views: VIEWS.slice(0, 2) },
];

const until = async (check, what, timeout = WAIT) => {
  const end = Date.now() + timeout;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

async function framesPass(page, count) {
  const start = await page.evaluate(() => window.__boatDeck.timings().frames);
  await until(() => page.evaluate((n) => window.__boatDeck.timings().frames >= n, start + count), `${count} frames`);
}

// Mean luminance of the picture on screen, 0 to 255.
const brightness = (page) =>
  page.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].find((c) => c.style.display !== "none" && c.width > 1);
    const context = canvas.getContext("2d");
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    let bright = 0;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += y;
      if (y > 200) bright += 1;
    }
    return { mean: sum / (data.length / 4), brightShare: bright / (data.length / 4), width: canvas.width, height: canvas.height };
  });

// The crossing, from the brief to the lab. Each step waits for what the
// page shows, so a missing screen fails here with what was awaited.
async function crossing(browser) {
  const result = { pictures: {}, steps: [] };
  const note = (step, detail = "") => {
    result.steps.push(step);
    console.log(`run: ${step}`, detail);
  };
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => {
    window.__obscuraReadback = true;
  });
  const hud = () => page.evaluate(() => window.__boatDeck?.hud ?? null);
  const phase = async () => (await hud())?.phase ?? null;
  const reach = (wanted) => until(async () => (await phase()) === wanted, `the ${wanted}`);
  const picture = async (name) => {
    await framesPass(page, FRAMES);
    const file = path.join(out, `${name}.png`);
    await page.screenshot({ path: file });
    await page.screenshot({ path: file.replace(/\.png$/, ".jpg"), type: "jpeg", quality: 82 });
    result.pictures[name] = { file: path.basename(file), ...(await brightness(page)) };
    console.log(`run: picture ${name}`, JSON.stringify(result.pictures[name]));
  };
  const deck = "[data-deck]";
  // A screen of the page as it stands (the letter, the lost card, the lab).
  const shot = async (name) => {
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 82 });
    result.pictures[name] = { file: `${name}.png` };
  };
  // A software GPU draws a frame in seconds while the crossing's clocks run
  // in real time: the clock is held for pictures and let go to play.
  const hold = (phase, time = 0) => page.evaluate(([p, t]) => window.__boatDeck.skipTo(p, t, { hold: true }), [phase, time]);
  const release = (phase, time = 0) => page.evaluate(([p, t]) => window.__boatDeck.skipTo(p, t), [phase, time]);

  await page.goto(`${base}/boat-deck?run`, { waitUntil: "load" });
  await reach("brief");
  await hold("brief", 1.5);
  await page.getByText("TEMPORAL LINK").waitFor();
  await page.getByText("15 April").waitFor();
  result.mode = await page.evaluate(() => window.__boatDeck.mode);
  note("brief", result.mode);
  await release("brief", 1.5);
  await page.getByRole("button", { name: /Skip/ }).click();
  await reach("run");
  const clock = page.locator('[data-hud="clock"]');
  await clock.waitFor();
  assert.match(await clock.textContent(), /^\d\d:\d\d$/, "the run shows its clock");
  note("run", await clock.textContent());
  await hold("run");
  await picture("run-start");

  // The steam across the deck, then the wheel held until the valve is shut.
  await page.evaluate(() => window.__boatDeck.teleport({ x: 2.9, z: -23.6, yaw: -0.12, pitch: -0.04 }));
  await picture("run-steam");
  await page.evaluate(() => window.__boatDeck.teleport({ x: 3.3, z: -26.4, yaw: -0.4, pitch: -0.1 }));
  await page.getByText("Turn the red valve").waitFor();
  await release("run", 8);
  await page.focus(deck);
  await page.keyboard.down("KeyE");
  await until(async () => (await hud()).pressure >= 0.999, "the valve to shut");
  await page.keyboard.up("KeyE");
  await hold("run", 8);
  note("valve", "pressure 1");

  // The deck beyond the steam: the falls, the passenger at the line and the
  // gate's people.
  await page.evaluate(() => window.__boatDeck.teleport({ x: 3.4, z: -40.5, yaw: -0.05, pitch: -0.02 }));
  await picture("run-crowd");

  // Lost, and rewound: the run starts over, its clock full and the steam on.
  await page.evaluate(() => window.__boatDeck.skipTo("lost"));
  await page.getByText("The hymn has begun.").waitFor();
  await shot("lost");
  note("lost");
  await page.getByRole("button", { name: "REWIND THE CROSSING" }).click();
  await reach("brief");
  const rewound = await hud();
  assert.equal(rewound.left, rewound.total, "rewinding fills the clock");
  assert.equal(rewound.pressure, 0, "rewinding opens the steam again");
  note("rewound", JSON.stringify({ left: rewound.left, pressure: rewound.pressure }));

  // The letter, the hymn, and Return to lab.
  await page.evaluate(() => window.__boatDeck.skipTo("letter"));
  await page.getByRole("button", { name: "HEAR THE HYMN" }).waitFor();
  await shot("letter");
  await page.getByRole("button", { name: "HEAR THE HYMN" }).click();
  await reach("quiet");
  await page.evaluate(() => window.__boatDeck.skipTo("hymn", 30));
  await page.getByText("Johnann Law Hume Costin was born").waitFor();
  await shot("hymn");
  note("hymn");
  await page.getByRole("button", { name: "Return to lab" }).click();
  await reach("return");
  await page.getByText("One more note.").waitFor();
  await until(async () => (await hud()).subtitle === null, "the return's words to end");
  await page.focus(deck);
  for (const key of ["Digit1", "Digit6", "Digit1", "Digit2"]) await page.keyboard.press(key);
  await page.getByText("A reply from the deck").waitFor();
  note("lab", "1-6-1-2 answered");
  await shot("lab");
  await page.getByRole("button", { name: "PLAY AGAIN" }).click();
  await reach("brief");
  const again = await hud();
  assert.equal(again.left, again.total, "playing again fills the clock");
  note("again");
  result.errors = errors;
  await context.close();

  // On a phone: the brief's Skip by touch, and the deck's touch buttons.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const touch = await phone.newPage();
  touch.setDefaultTimeout(WAIT);
  const touchErrors = [];
  touch.on("pageerror", (error) => touchErrors.push(error.message));
  touch.on("console", (message) => {
    if (message.type() === "error") touchErrors.push(message.text());
  });
  await touch.addInitScript(() => {
    window.__obscuraReadback = true;
  });
  await touch.goto(`${base}/boat-deck?run`, { waitUntil: "load" });
  await until(() => touch.evaluate(() => window.__boatDeck?.hud?.phase === "brief"), "the phone's brief");
  await touch.evaluate(() => window.__boatDeck.skipTo("brief", 1.5));
  await touch.getByRole("button", { name: /Skip/ }).tap();
  await until(() => touch.evaluate(() => window.__boatDeck.hud.phase === "run"), "the phone's run");
  for (const name of ["USE", "Brace", "Run", "Find"]) await touch.getByRole("button", { name, exact: true }).waitFor();
  await touch.evaluate(() => window.__boatDeck.skipTo("run", 0, { hold: true }));
  await framesPass(touch, 3);
  await touch.screenshot({ path: path.join(out, "phone-run.png") });
  result.phone = { errors: touchErrors };
  note("phone", "touch buttons shown");
  await phone.close();
  return result;
}

// The logbook and the ship survey, from the title, and the crossing after.
async function surveyCheck(browser) {
  const result = { pictures: {}, steps: [] };
  const note = (step, detail = "") => {
    result.steps.push(step);
    console.log(`survey: ${step}`, detail);
  };
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => {
    window.__obscuraReadback = true;
  });
  const hud = () => page.evaluate(() => window.__boatDeck?.hud ?? null);
  const shot = async (name, { measured = true } = {}) => {
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 82 });
    result.pictures[name] = { file: `${name}.png`, ...(measured ? await brightness(page) : {}) };
  };

  await page.goto(`${base}/boat-deck`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Ship survey, history & controls" }).click();
  await page.getByRole("heading", { name: "What we know" }).waitFor();
  await page.getByText("John Law Hume was twenty-one", { exact: false }).waitFor();
  await shot("survey-logbook", { measured: false });
  note("logbook");

  await page.getByRole("button", { name: "Explore the ship" }).click();
  await until(async () => (await hud())?.phase === "survey", "the survey");
  await page.getByRole("heading", { name: "The liner" }).waitFor();
  await page.getByText("EXTERIOR MODEL     /     01     OF     12").waitFor();
  await framesPass(page, FRAMES);
  await shot("survey-liner");
  result.mode = await page.evaluate(() => window.__boatDeck.mode);
  note("the liner", JSON.stringify(result.pictures["survey-liner"]));

  await page.focus("[data-deck]");
  await page.keyboard.press("ArrowRight");
  await until(async () => (await hud()).survey.index === 1, "the right arrow to the counter stern");
  await page.getByRole("button", { name: "Next" }).click();
  await until(async () => (await hud()).survey.index === 2, "Next to the docking bridge");
  await page.getByRole("button", { name: "Previous" }).click();
  await page.getByRole("button", { name: "Previous" }).click();
  await page.getByRole("button", { name: "Previous" }).click();
  await until(async () => (await hud()).survey.index === 11, "Previous to wrap round to the port bow");
  await page.getByRole("heading", { name: "The port bow" }).waitFor();
  await framesPass(page, FRAMES);
  await shot("survey-bow");
  note("browsed", "→, Next, Previous ×3 to 12 of 12");

  await page.getByRole("button", { name: "Back to logbook" }).click();
  await page.getByRole("heading", { name: "What we know" }).waitFor();
  await page.getByRole("button", { name: "BACK", exact: true }).click();
  await page.getByRole("button", { name: /CROSS TO 1912/ }).waitFor();
  note("back to the title");

  // The crossing begins from the title after the survey, from its start.
  await page.getByRole("button", { name: /CROSS TO 1912/ }).click();
  await until(async () => (await hud())?.phase === "brief", "the brief after the survey");
  const begun = await hud();
  assert.equal(begun.left, begun.total, "the crossing starts with its whole clock");
  note("crossed", `left ${begun.left}`);
  result.errors = errors;
  await context.close();
  return result;
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-features=Vulkan"],
  });
  const summary = { base, frames: FRAMES, viewports: {} };
  try {
    for (const setup of ONLY === "run" || ONLY === "survey" ? [] : VIEWPORTS) {
      const context = await browser.newContext({ viewport: setup.viewport, deviceScaleFactor: setup.deviceScaleFactor, isMobile: setup.isMobile, hasTouch: setup.hasTouch });
      const page = await context.newPage();
      page.setDefaultTimeout(600000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.addInitScript(() => {
        window.__obscuraReadback = true;
      });
      const opened = Date.now();
      await page.goto(`${base}/boat-deck?aboard`, { waitUntil: "load" });
      await until(() => page.evaluate(() => Boolean(window.__boatDeck)), "the deck to load");
      const ready = Date.now() - opened;
      const mode = await page.evaluate(() => window.__boatDeck.mode);
      console.log(`${setup.name}: loaded in ${ready} ms, drawn by ${mode}`);
      await framesPass(page, 2);
      const firstFrame = Date.now() - opened;
      console.log(`${setup.name}: two frames by ${firstFrame} ms`, JSON.stringify(await page.evaluate(() => window.__boatDeck.timings().median)));

      // Walking: hold W for a second and the walker moves forward.
      const before = await page.evaluate(() => window.__boatDeck.state);
      await page.evaluate(() => window.__boatDeck.keyDown("KeyW"));
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.__boatDeck.keyUp("KeyW"));
      const after = await page.evaluate(() => window.__boatDeck.state);
      const walked = Math.hypot(after.x - before.x, after.z - before.z);

      const views = {};
      for (const view of setup.views) {
        await page.evaluate((v) => window.__boatDeck.teleport(v), view);
        await framesPass(page, FRAMES);
        const file = path.join(out, `${setup.name}-${view.name}.png`);
        await page.screenshot({ path: file });
        await page.screenshot({ path: file.replace(/\.png$/, ".jpg"), type: "jpeg", quality: 82 });
        views[view.name] = { file: path.basename(file), ...(await brightness(page)) };
        console.log(`${setup.name} ${view.name}`, JSON.stringify(views[view.name]));
      }
      const timings = await page.evaluate(() => {
        const t = window.__boatDeck.timings();
        return { mode: t.mode, frames: t.frames, median: t.median, p95: t.p95, gpu: t.gpu, gi: t.stats?.gi ?? null, exposure: t.stats?.exposure ?? null, lights: t.stats?.lights ?? null, size: t.stats?.size ?? null };
      });
      summary.viewports[setup.name] = { mode, readyMs: ready, firstFrameMs: firstFrame, walkedMetres: walked, views, timings, errors };
      console.log(setup.name, JSON.stringify(summary.viewports[setup.name].timings));
      await context.close();
    }

    // The WebGL stand-in, for browsers without WebGPU.
    if (ONLY !== "run" && ONLY !== "survey") {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${base}/boat-deck?aboard&engine=webgl`, { waitUntil: "load" });
      await until(() => page.evaluate(() => Boolean(window.__boatDeck)), "the WebGL deck to load");
      await framesPass(page, 20);
      await page.screenshot({ path: path.join(out, "desktop-webgl.png") });
      await page.screenshot({ path: path.join(out, "desktop-webgl.jpg"), type: "jpeg", quality: 82 });
      summary.webgl = { mode: await page.evaluate(() => window.__boatDeck.mode), timings: await page.evaluate(() => window.__boatDeck.timings()), errors };
      await context.close();
    }

    if (ONLY !== "walk" && ONLY !== "survey") summary.run = await crossing(browser);
    if (ONLY !== "walk" && ONLY !== "run") summary.survey = await surveyCheck(browser);
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
  }

  for (const [name, result] of Object.entries(summary.viewports)) {
    assert.equal(result.mode, "obscura", `${name} is drawn by Obscura`);
    assert.deepEqual(result.errors, [], `${name} raised no errors`);
    assert.ok(result.walkedMetres > 0.3, `${name}: walking moves the eye (${result.walkedMetres} m)`);
    assert.ok(result.views["port-boats"].mean > 3, `${name}: the deck is lit`);
  }
  if (ONLY !== "run" && ONLY !== "survey") assert.equal(summary.webgl.mode, "webgl");
  if (ONLY !== "walk" && ONLY !== "run") {
    const { survey } = summary;
    assert.equal(survey.mode, "obscura", "the survey is drawn by Obscura");
    assert.deepEqual(survey.errors, [], "the logbook and the survey raised no errors");
    assert.ok(survey.pictures["survey-liner"].mean > 3, "the liner is lit in the survey");
  }
  if (ONLY !== "walk" && ONLY !== "survey") {
    const { run } = summary;
    assert.equal(run.mode, "obscura", "the crossing is drawn by Obscura");
    assert.deepEqual(run.errors, [], "the crossing raised no errors");
    assert.deepEqual(run.phone.errors, [], "the crossing on a phone raised no errors");
    assert.ok(run.pictures["run-start"].mean > 3, "the deck is lit at the start of the run");
  }
  console.log("Boat deck checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
