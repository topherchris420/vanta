const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { experiments, experimentAt, seriesAt } = require("../data/experiments");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://mitpress.vercel.app";
const CORE = ["/", "/studio", "/research"];
const COMPANIONS = { "/returning-note": "/second-hearing", "/held-note": "/studio", "/boat-deck": "/studio" };
const UNLISTED = ["/altma", "/umbra"];

// Every page file the static export writes, as the address a visitor types.
function routes(dir = path.join(ROOT, "pages"), base = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return entry.name === "api" ? [] : routes(path.join(dir, entry.name), `${base}/${entry.name}`);
    }
    const name = entry.name.replace(/\.(js|jsx|ts|tsx)$/, "");
    if (name === entry.name || name.startsWith("_") || name === "404" || name === "500") return [];
    if (name === "index") return [base || "/"];
    return [`${base}/${name}`];
  });
}

const sorted = (list) => [...list].sort();

test("every page is a core page, an open experiment, a companion or an unlisted route", () => {
  assert.deepEqual(sorted(routes()), sorted([...CORE, ...Object.keys(COMPANIONS), ...UNLISTED, ...experiments.map(({ href }) => href)]));
});

test("each companion is discoverable from its parent and links back", () => {
  for (const [child, parent] of Object.entries(COMPANIONS)) {
    const childPage = fs.readFileSync(path.join(ROOT, "pages", `${child}.js`), "utf8");
    const parentFile = parent === "/studio" ? "components/studio/StudioIndex.js" : `pages${parent}.js`;
    const parentPage = fs.readFileSync(path.join(ROOT, parentFile), "utf8");
    assert.ok(parentPage.includes(`href="${child}"`), `${parent} links to ${child}`);
    assert.ok(childPage.includes(`href="${parent}"`), `${child} links to ${parent}`);
  }
});

test("the sitemap lists each public entry point once and omits unlisted routes", () => {
  const xml = fs.readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");
  const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc);
  assert.equal(new Set(listed).size, listed.length, "no page is listed twice");
  listed.forEach((loc) => assert.ok(loc.startsWith(`${SITE}/`), `${loc} is on the canonical host`));
  assert.deepEqual(sorted(listed.map((loc) => loc.slice(SITE.length))), sorted(routes().filter((href) => !UNLISTED.includes(href))));
  const robots = fs.readFileSync(path.join(ROOT, "public/robots.txt"), "utf8");
  assert.match(robots, new RegExp(`^Sitemap: ${SITE}/sitemap\\.xml$`, "m"));
});

test("each experiment says what it is in a sentence that fits a search snippet", () => {
  assert.equal(new Set(experiments.map(({ href }) => href)).size, experiments.length);
  assert.equal(new Set(experiments.map(({ title }) => title)).size, experiments.length);
  for (const { href, title, action, description } of experiments) {
    assert.match(href, /^\/[a-z0-9/-]+$/, `${href} is a plain site path`);
    assert.ok(title.trim() && action.trim(), `${href} has a title and a shelf line`);
    assert.ok(description.length >= 50 && description.length <= 160, `${href} description is ${description.length} characters`);
    assert.match(description, /[.?!]$/, `${href} description ends a sentence`);
  }
  assert.throws(() => experimentAt("/not-an-experiment"), /data\/experiments\.js/);
});

test("experiment pages read their head from the shelf instead of restating it", () => {
  for (const { href } of experiments) {
    const source = fs.readFileSync(path.join(ROOT, "pages", `${href}.js`), "utf8");
    assert.ok(source.includes(`<ExperimentHead href="${href}" />`), `${href} renders its own shelf entry`);
    assert.doesNotMatch(source, /<title>|name="description"|rel="canonical"|og:/, `${href} restates head tags`);
  }
});

test("the open experiments read as one series that returns to its start", () => {
  const total = experiments.length;
  experiments.forEach(({ href }, index) => {
    const place = seriesAt(href);
    assert.equal(place.number, index + 1, `${href} is plate ${index + 1}`);
    assert.equal(place.total, total);
    assert.equal(place.next, experiments[(index + 1) % total], `${href} hands on to the next plate`);
    assert.equal(place.previous, experiments[(index - 1 + total) % total], `${href} remembers the plate before it`);
  });
  assert.throws(() => seriesAt("/not-an-experiment"), /data\/experiments\.js/);
});

test("every experiment page opens and closes with the series frame", () => {
  for (const { href } of experiments) {
    const source = fs.readFileSync(path.join(ROOT, "pages", `${href}.js`), "utf8");
    assert.ok(source.includes(`<ExperimentNav href="${href}" />`), `${href} opens with the series bar`);
    assert.ok(source.includes(`<ExperimentNext href="${href}" />`), `${href} hands on to the next plate`);
    assert.equal((source.match(/aria-label="Experiment navigation"/g) ?? []).length, 0, `${href} keeps no navigation of its own`);
    assert.doesNotMatch(source, /EXPERIMENT \d|INSTRUMENT \d/, `${href} leaves numbering to the series`);
  }
});
