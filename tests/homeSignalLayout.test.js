const assert = require("node:assert/strict");
const { once } = require("node:events");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const test = require("node:test");

const HOST = "127.0.0.1";
const ROOT = path.resolve(__dirname, "..");
const NEXT_BIN = require.resolve("next/dist/bin/next");

const delay = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const findAvailablePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once("error", reject);
    probe.listen(0, HOST, () => {
      const { port } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });

const startNextServer = (port) => {
  const output = [];
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "dev", "--hostname", HOST, "--port", String(port)],
    {
      cwd: ROOT,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }
  );

  child.stdout.on("data", (chunk) => output.push(chunk.toString()));
  child.stderr.on("data", (chunk) => output.push(chunk.toString()));

  return { child, output };
};

const waitForRenderedHome = async (url, child, output) => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(
        `Next dev server exited with ${child.exitCode}.\n${output.join("")}`
      );
    }

    try {
      const response = await fetch(url);
      if (response.status) return response;
    } catch {
      // The server is still starting.
    }

    await delay(250);
  }

  throw new Error(`Next dev server did not respond.\n${output.join("")}`);
};

const stopNextServer = async (child) => {
  if (child.exitCode !== null) return;

  const exited = once(child, "exit");
  child.kill();
  await Promise.race([exited, delay(3000)]);

  if (child.exitCode === null) {
    child.kill("SIGKILL");
    await Promise.race([once(child, "exit"), delay(1000)]);
  }
};

test(
  "rendered home is a silent five-channel Resonant Instrument",
  { timeout: 120000 },
  async (t) => {
    const practice = require("../data/practice");
    const port = await findAvailablePort();
    const { child, output } = startNextServer(port);
    t.after(() => stopNextServer(child));

    const response = await waitForRenderedHome(
      `http://${HOST}:${port}/`,
      child,
      output
    );
    const html = await response.text();

    assert.equal(response.status, 200);
    const channelIds = practice.channels.map((channel) => channel.id);
    assert.deepEqual(channelIds, ["writing", "instruments", "worlds", "art", "music"]);

    const workIndex = html.match(/<nav[^>]*aria-label="Choose an instrument"[\s\S]*?<\/nav>/)?.[0] ?? "";
    assert.ok(workIndex, "visitors can scan all five instruments before exploring");
    for (const id of channelIds) {
      assert.ok(workIndex.includes(`href="#signal-${id}"`), `index reaches ${id}`);
    }
    for (const work of practice.works) {
      assert.ok(workIndex.includes(`href="#work-${work.id}"`), `index reaches ${work.title}`);
      assert.ok(html.includes(`id="work-${work.id}"`), `target exists for ${work.title}`);
    }
    assert.match(html, /<dialog[^>]*aria-label="Explore the portfolio"/);
    assert.match(html, /href="\/research"[^>]*>\s*Research/);
    ["Five notes.", "One chord.", "Visit the 3D studio", "Browse the work", "Browse with sound", "captain of my soul"]
      .forEach((copy) => assert.ok(html.includes(copy), `missing rendered copy: ${copy}`));

    const dispatch = html.match(/<nav[^>]*aria-label="Recent work and demos"[\s\S]*?<\/nav>/)?.[0] ?? "";
    assert.match(html, /href="#lab-dispatch"/);
    assert.match(html, /id="lab-dispatch"/);
    const { resolveDispatch } = require("../lib/practice");
    for (const { title, href } of resolveDispatch(practice.dispatch, practice.works)) {
      assert.ok(dispatch.includes(`href="${href.replaceAll("&", "&amp;")}"`), `dispatch reaches ${title}`);
    }

    // React escapes these in rendered text and attributes alike.
    const escaped = (text) =>
      text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;");
    const { experiments, seriesAt } = require("../data/experiments");
    const shelf = html.match(/<nav[^>]*aria-label="Interactive experiments"[\s\S]*?<\/nav>/)?.[0] ?? "";
    assert.doesNotMatch(html, /href="\/(?:altma|umbra)"/);
    experiments.forEach(({ href }, index) => {
      const plate = String(index + 1).padStart(2, "0");
      assert.match(shelf, new RegExp(`href="${href}"[^>]*>\\s*<i[^>]*aria-hidden="true"[^>]*><svg[\\s\\S]*?<\\/svg><span>${plate}<\\/span><\\/i>`), `the shelf illustrates and numbers ${href} as plate ${plate}`);
    });
    for (const { href, title, action } of experiments) {
      assert.ok(shelf.includes(`href="${href}"`), `experiment shelf reaches ${href}`);
      assert.ok(shelf.includes(`<strong>${escaped(title)}</strong>`), `experiment shelf names ${title}`);
      assert.ok(shelf.includes(escaped(action)), `experiment shelf says what to do at ${href}`);
    }

    // The studio stands across the page by day and after dark; one labelled
    // slider moves between the two, and both ways in are plain links.
    const studioWindow = html.match(/<section[^>]*aria-labelledby="studio-window-title"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.match(studioWindow, /<h2[^>]*>Deus sive Natura<\/h2>/);
    for (const light of ["day", "night"]) {
      assert.ok(studioWindow.includes(`srcSet="/studio/window-${light}-960.webp 960w, /studio/window-${light}.webp 1600w"`));
    }
    assert.match(studioWindow, /<input[^>]*type="range"[^>]*aria-label="[^"]+"/);
    assert.match(studioWindow, /<a[^>]*href="\/studio"/);
    assert.match(studioWindow, /<a[^>]*href="\/studio\?tier=ultra"/);
    // The README can link straight to the film even without hydration.
    const film = html.match(/<section id="the-last-light"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.ok(film.includes("The Last Light"));
    assert.ok(film.includes("Come for the art. Stay for the light."));
    const player = film.match(/<video[^>]*>/)?.[0] ?? "";
    assert.match(player, /controls/);
    assert.match(player, /playsinline/i);
    assert.match(player, /preload="none"/);
    assert.doesNotMatch(player, /autoplay/i);
    assert.ok(player.includes('src="/films/the-last-light.mp4"'));
    assert.ok(player.includes('poster="/films/the-last-light.webp"'));
    assert.match(film, /<track[^>]*kind="captions"[^>]*src="\/films\/the-last-light.vtt"/);
    assert.match(film, /<a[^>]*href="\/films\/the-last-light.mp4"/);
    assert.match(film, /<a[^>]*href="\/studio"/);
    for (const extension of ["webp", "vtt", "mp4"]) {
      const asset = await fetch(`http://${HOST}:${port}/films/the-last-light.${extension}`, {
        method: "HEAD",
      });
      assert.equal(asset.status, 200, `the film's ${extension} file is available`);
    }
    const readme = require("node:fs").readFileSync(path.join(ROOT, "README.md"), "utf8");
    assert.ok(readme.includes("https://mitpress.vercel.app/#the-last-light"));
    assert.ok(readme.includes("Come for the art. Stay for the light."));
    // A stranger learns what Christopher makes before any metaphor.
    const hero = html.match(/<section[^>]*id="top"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.match(hero, /I make strange things/);
    assert.match(hero, /<p[^>]*>captain of my soul<\/p>/, "the line stands alone; the header has the name");
    // The archive stands at the door to the atlas it draws. Without scripts it
    // is a still and a link.
    const gateway = html.match(/<section[^>]*aria-labelledby="research-gateway-title"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.match(gateway, /displayPedestalCanvas/);
    assert.match(gateway, /<a[^>]*href="\/research"[^>]*>Cross into the atlas<\/a>/);
    // The plate is one canvas behind the page; the layout only leaves it slots.
    assert.match(html, /<canvas[^>]*aria-hidden="true"/);
    assert.deepEqual(
      [...html.matchAll(/data-plate="([a-z]+)"/g)].map(([, slot]) => slot),
      ["hero", "index", ...channelIds, "intervals", "coda"]
    );
    // Before hydration each chime is an ordinary link, independent of WebGL or audio.
    assert.ok(hero.includes('aria-label="Portfolio instruments"'));
    for (const { id, note, title } of practice.channels) {
      const link = hero.match(new RegExp(`<a href="#signal-${id}"[^>]*>([\\s\\S]*?)</a>`))?.[1] ?? "";
      assert.ok(link.includes(`>${note}<`) && link.includes(`>${title}<`), `static chime reaches ${id}`);
    }
    const practiceIntro = html.match(/<section[^>]*id="practice"[\s\S]*?<\/section>/)?.[0] ?? "";
    ["Research systems", "Artificial worlds", "physics", "poems", "Indigo People"]
      .forEach((copy) => assert.ok(practiceIntro.includes(copy), `intro does not say: ${copy}`));
    assert.match(practiceIntro, /<p[^>]*class="[^"]*signalQuestion[^"]*"[^>]*>What happens if we actually try it\?<\/p>/);

    assert.ok(html.includes('aria-label="Signal channels"'));
    assert.match(html, /<section[^>]*id="top"[^>]*aria-labelledby="signal-title"/);
    assert.doesNotMatch(html, /<div[^>]*id="top"/);
    channelIds.forEach((id) =>
      assert.equal((html.match(new RegExp(`data-signal-channel="${id}"`, "g")) ?? []).length, 1)
    );
    assert.equal((html.match(/data-signal-channel="hero"/g) ?? []).length, 1);
    // Intervals and the atlas gateway rest the instrument; the footer is the
    // coda, where all five notes sound as the chord the headline promised.
    assert.equal((html.match(/data-signal-channel="rest"/g) ?? []).length, 2);
    const footer = html.match(/<footer[^>]*id="contact"[\s\S]*?<\/footer>/)?.[0] ?? "";
    assert.match(footer, /data-signal-channel="coda"/);
    assert.ok(footer.includes("G3 · C4 · E4 · G4 · C5"), "the coda names its notes");
    assert.ok(footer.includes("C major"), "and the chord they make");

    // Every work renders with an anchor, its question, and every receipt.
    practice.works.forEach((work) => {
      assert.ok(html.includes(`id="work-${work.id}"`), `missing work ${work.id}`);
      work.evidence.forEach((link) =>
        assert.ok(html.includes(link.href.replace(/&/g, "&amp;")), `missing receipt ${link.href}`)
      );
    });
    const observatory = "https://lop-nur-twin.vercel.app/research-intelligence/";
    const homeLinks = html.match(/<nav[^>]*aria-label="Where the work lives"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const rainCard = html.match(/<li[^>]*id="work-rain"[\s\S]*?<\/li>/)?.[0] ?? "";
    assert.ok(homeLinks.includes(`href="${observatory}"`));
    assert.ok(homeLinks.includes("R.A.I.N. Observatory"));
    assert.ok(rainCard.includes(`href="${observatory}"`));
    assert.ok(rainCard.includes("Open the research observatory"));
    assert.ok(rainCard.includes("/lop-nur-twin/tree/main/src/rain"));
    assert.ok(!rainCard.includes("/james_library"));
    assert.ok(html.includes("https://rainlabteam.vercel.app/life"), "ECHO keeps its exhibit link");

    [
      "https://mitpress.vercel.app/",
      "mailto:christopher@vers3dynamics.com",
      "https://huggingface.co/ciaochris",
      "https://github.com/topherchris420",
      "https://papers.ssrn.com/sol3/cf_dev/AbsByAuth.cfm?per_id=7684976",
      "https://vers3dynamics.com/",
    ].forEach((url) => assert.ok(html.includes(url), `missing rendered URL: ${url}`));

    // Real artifacts, not decoration: served locally, sized, lazy.
    ["/work/circle-polygraph.webp", "/work/pine-gap-agent-run.webp", "/work/impasto-head.webp", "/work/green-machine-cover.webp", "/work/cymatics-circular-bloom.webp"]
      .forEach((src) => assert.match(html, new RegExp(`<img[^>]*src="${src}"[^>]*>`)));
    (html.match(/<img[^>]*>/g) ?? []).forEach((img) => {
      assert.match(img, /width="\d+"/);
      assert.match(img, /height="\d+"/);
      assert.match(img, /loading="lazy"/);
      assert.match(img, /alt="[^"]{20,}"/);
    });
    // The recording waits to be asked.
    assert.match(html, /<audio[^>]*preload="none"/);
    assert.doesNotMatch(html, /<audio[^>]*autoplay/i);

    // Intervals are tunable, and all start released.
    assert.ok(html.includes("Same question, another instrument."));
    assert.equal((html.match(/<li[^>]*id="interval-/g) ?? []).length, practice.threads.length);
    assert.ok(html.includes(practice.epigraph.href.replace(/&/g, "&amp;")));

    // Now is a curated pointer at a work, not a feed.
    assert.match(html, new RegExp(`href="#work-${practice.now.work}"`));

    [
      "A studio of one, tuned to many frequencies.",
      "Off the grid",
      "Knicks in 5",
      "Hi, I",
      "Open to collaborations",
      "Latest build",
      "Lop Nur Twin game",
      "Explore AI/ML Projects",
      "Read Inspiration Source",
      "consciousness engine",
      "SINGULARITY PORTAL",
    ].forEach((copy) =>
      assert.ok(!html.includes(copy), `retired copy still rendered: ${copy}`)
    );

    // Metadata puts the person first; the lab is an affiliation.
    assert.match(html, /<title[^>]*>Christopher Woodyard — Vanta<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/mitpress\.vercel\.app\/"/);
    assert.match(html, /<meta property="og:site_name" content="Vanta"/);
    const jsonLd = JSON.parse(
      html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1]
    );
    const personNode = jsonLd["@graph"].find((node) => node["@type"] === "Person");
    assert.equal(personNode.name, "Christopher Woodyard");
    assert.equal(personNode.jobTitle, undefined, "a job title is not the person");
    assert.equal(personNode.affiliation.name, "Vers3Dynamics");
    assert.ok(personNode.sameAs.includes("https://github.com/topherchris420"));

    assert.ok(html.includes('aria-pressed="false"'));
    assert.ok(html.includes("Sound off"));
    assert.ok(!html.includes("Sound on"));
    assert.ok(html.includes('data-sound="off"'));
    assert.ok(!html.includes('data-sound="on"'));

    // The console boots untuned on the hero, and no channel claims the signal
    // until the visitor scrolls or previews one.
    assert.ok(html.includes('data-tuned="false"'));
    assert.ok(!html.includes('data-tuned="true"'));
    assert.ok(html.includes("Standby"));
    assert.doesNotMatch(html, /data-active="true"/, "no channel claims the signal yet");
    assert.ok(!html.includes("SIGNAL ACTIVE"));
    assert.ok(!html.includes('data-chord="true"'));
    assert.ok(html.includes("Scroll to tune"));

    // The rail is keyboard-tunable and says so to assistive technology.
    assert.ok(html.includes('aria-describedby="frequency-rail-hint"'));
    assert.ok(html.includes("Use the arrow keys to tune between channels."));

    // Every title is as wide as its string, and every unbreakable one publishes
    // the width it needs, so no display type is ever clipped.
    const { createChordGeometry, measureInk } = require("../lib/chordGeometry");
    const geometry = createChordGeometry(practice.channels);
    for (const { id, title } of practice.channels) {
      const { length, width } = geometry.byId[id];
      const opening = html.match(new RegExp(`<section id="signal-${id}"[^>]*>`))?.[0] ?? "";
      assert.ok(opening.includes(`--length:${length}`), `${title} takes its string's length`);
      assert.ok(opening.includes(`--title-em:${measureInk(title, width).ink.toFixed(3)}`), `${title} publishes its width`);
    }
    assert.match(html, /--headline-em:\d+\.\d+/, "the headline publishes its width");

    const notFoundResponse = await fetch(
      `http://${HOST}:${port}/missing-signal-test-route`
    );
    const notFoundHtml = await notFoundResponse.text();
    const notFoundMain = notFoundHtml.match(/<main[\s\S]*?<\/main>/)?.[0] ?? "";

    assert.equal(notFoundResponse.status, 404);
    assert.ok(notFoundHtml.includes('href="#main-content"'));
    assert.match(notFoundMain, /<main[^>]*id="main-content"/);
    assert.ok(notFoundMain.includes(">404<"));
    assert.ok(notFoundMain.includes("Back to the signal"));
    assert.equal((notFoundMain.match(/<a\b/g) ?? []).length, 1);
    assert.ok(notFoundMain.includes('href="/"'));
    assert.ok(!notFoundMain.includes('href="/#work"'));

    const researchResponse = await fetch(
      `http://${HOST}:${port}/research`
    );
    const researchHtml = await researchResponse.text();
    assert.equal(researchResponse.status, 200);
    assert.ok(researchHtml.includes("Research atlas"));
    assert.ok(researchHtml.includes("Local catalog"));
    assert.ok(researchHtml.includes("Portfolio"));
    assert.ok(researchHtml.includes("Catalog entry"));
    assert.ok(researchHtml.includes("Quantum Information"));
    assert.ok(researchHtml.includes("not an endorsement or a verification"));

    // The studio: reachable from the nav, rendered on the server as text
    // first, silent, and complete without WebGL.
    assert.match(html, /href="\/studio"[^>]*>\s*Studio/);
    const studioResponse = await fetch(`http://${HOST}:${port}/studio`);
    const studioHtml = await studioResponse.text();
    assert.equal(studioResponse.status, 200);
    ["VANTA", "Come in. I’ve left a little of myself", "Enter the Studio", "Explore the Original Portfolio", "Guided Tour"].forEach(
      (copy) => assert.ok(studioHtml.includes(copy), `studio intro says: ${copy}`)
    );
    assert.match(studioHtml, /<a[^>]*href="\/"[^>]*>Explore the Original Portfolio<\/a>/);
    assert.match(studioHtml, /href="#studio-index"/, "a skip link reaches the text index");
    const studioIntro = studioHtml.match(/<section[^>]*aria-labelledby="studio-title"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.match(studioIntro, /<button[^>]*>Play the Chord Press<\/button>/, "the instrument is available from the opening screen");
    assert.match(studioHtml, /<link rel="canonical" href="https:\/\/mitpress\.vercel\.app\/studio"/);
    const index = studioHtml.match(/<section[^>]*id="studio-index"[\s\S]*?<\/section>/)?.[0] ?? "";
    assert.ok(index, "the studio index is server-rendered");
    ["The Library", "The Workbench", "The Simulation Room", "The Gallery", "The Recording Studio", "Event Horizon Archive"].forEach(
      (room) => assert.ok(index.includes(room), `the index lists ${room}`)
    );
    practice.works.forEach((work) => {
      assert.ok(index.includes(work.title.replace(/&/g, "&amp;")), `the index names ${work.id}`);
      work.evidence.forEach((link) =>
        assert.ok(index.includes(link.href.replace(/&/g, "&amp;")), `the index keeps receipt ${link.href}`)
      );
    });
    assert.match(studioHtml, /<audio[^>]*preload="none"/);
    assert.doesNotMatch(studioHtml, /<audio[^>]*autoplay/i);
    assert.ok(studioHtml.includes("Sound off"));
    assert.ok(!studioHtml.includes("Sound on"));
    assert.ok(!studioHtml.includes("<canvas"), "no canvas is rendered before the browser asks for one");

    // A shared link to any page unfolds into a card with that page's own
    // address, title and description.
    const assertShareable = (page, path, title, description) => {
      const url = `https://mitpress.vercel.app${path}`;
      assert.ok(page.includes(`<link rel="canonical" href="${url}"`), `${path} names its canonical address`);
      assert.ok(page.includes(`<meta property="og:url" content="${url}"`), `${path} card links back to itself`);
      assert.ok(page.includes(`<meta property="og:title" content="${escaped(title)}"`), `${path} card is titled`);
      assert.ok(page.includes(`<meta name="twitter:title" content="${escaped(title)}"`), `${path} large card is titled`);
      if (description) {
        assert.ok(page.includes(`<meta name="description" content="${escaped(description)}"`), `${path} describes itself`);
        assert.ok(page.includes(`<meta property="og:description" content="${escaped(description)}"`), `${path} card describes it`);
      }
      assert.ok(page.includes('<meta property="og:image" content="https://mitpress.vercel.app/og-vanta.jpg"'), `${path} card has an image`);
      assert.ok(page.includes('<meta name="twitter:card" content="summary_large_image"'), `${path} unfolds as a large card`);
      assert.equal((page.match(/<link rel="canonical"/g) ?? []).length, 1, `${path} has one canonical address`);
      assert.equal((page.match(/<meta name="description"/g) ?? []).length, 1, `${path} has one description`);
    };
    assertShareable(studioHtml, "/studio", "Deus sive Natura — Christopher Woodyard · Vanta");
    assertShareable(researchHtml, "/research", "Research atlas — Christopher Woodyard");
    for (const { href, title, description } of experiments) {
      const response = await fetch(`http://${HOST}:${port}${href}`);
      const page = await response.text();
      assert.equal(response.status, 200, `${href} renders`);
      assert.match(page, /<title[^>]*>([^<]*)<\/title>/, `${href} has a title`);
      assert.equal(page.match(/<title[^>]*>([^<]*)<\/title>/)[1], `${escaped(title)} | Vanta`, `${href} is titled ${title}`);
      assertShareable(page, href, title, description);
      const place = seriesAt(href);
      const bar = page.match(/<nav[^>]*aria-label="Experiment navigation"[\s\S]*?<\/nav>/)?.[0] ?? "";
      assert.ok(bar.includes('href="/#experiments"'), `${href} leads back to the shelf`);
      assert.ok(bar.includes(`Experiment ${place.number} of ${place.total}`), `${href} names its place in the series`);
      const handoff = page.match(/<nav[^>]*aria-label="Continue the series"[\s\S]*?<\/nav>/)?.[0] ?? "";
      assert.ok(handoff.includes(`href="${place.next.href}"`), `${href} hands on to ${place.next.href}`);
      assert.ok(handoff.includes(escaped(place.next.action)), `${href} says what to do next`);
      assert.equal((handoff.match(/aria-current="page"/g) ?? []).length, 1, `${href} marks itself once in the series`);
      // The series loops, but only true neighbours are marked as such.
      const last = place.number === place.total;
      assert.equal(handoff.includes('rel="next"'), !last, `${href} marks next only when one follows`);
      assert.equal(handoff.includes('rel="prev"'), place.number > 1, `${href} marks prev only when one precedes`);
      if (last) assert.ok(handoff.includes("Begin again"), `${href} returns to the first plate`);
      for (const other of experiments) assert.ok(other.href === href || handoff.includes(`href="${other.href}"`), `${href} reaches ${other.href}`);
    }
  }
);
