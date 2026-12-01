const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { experiments, experimentAt } = require("../data/experiments");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://mitpress.vercel.app";
// The pages that are not experiments. A new page is one of these or goes on
// the shelf; either way it has to be added on purpose.
const CORE = ["/", "/studio", "/research"];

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

test("every page is a core page or an experiment on the shelf", () => {
  assert.deepEqual(sorted(routes()), sorted([...CORE, ...experiments.map(({ href }) => href)]));
});

test("the sitemap lists every page once, and nothing else", () => {
  const xml = fs.readFileSync(path.join(ROOT, "public/sitemap.xml"), "utf8");
  const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc);
  assert.equal(new Set(listed).size, listed.length, "no page is listed twice");
  listed.forEach((loc) => assert.ok(loc.startsWith(`${SITE}/`), `${loc} is on the canonical host`));
  assert.deepEqual(sorted(listed.map((loc) => loc.slice(SITE.length))), sorted(routes()));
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
