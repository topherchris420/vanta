const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { cards, snapshotDate, source, totalCents, usd } = require("../lib/studio/collectorCards");

test("the public snapshot has all eleven exact card grades and dated integer-cent estimates", () => {
  assert.equal(snapshotDate, "2026-12-28");
  assert.equal(source, "https://courtyard.io/user/vers3dynamics/collection");
  assert.equal(cards.length, 11);
  assert.equal(new Set(cards.map(card => card.id)).size, 11);
  assert.deepEqual(cards.map(card => card.fmvCents), [62130,2600,3240,43450,2310,15400,8290,310000,27680,2210,41100]);
  assert.equal(totalCents, 518410);
  assert.equal(usd(totalCents), "$5,184.10");
  assert.equal(cards.find(card => card.id === "poliwrath").grade, "PSA 10 GEM MINT");
  assert.equal(cards.find(card => card.id === "grey-felt-hat").grade, "CGC 9 MINT");
  for (const card of cards) {
    assert.ok(card.edition && card.grade && Number.isSafeInteger(card.fmvCents));
    assert.deepEqual(Object.keys(card), ["id", "name", "edition", "grade", "fmvCents"]);
  }
});

test("catalogue links to originals without embedding scans, and dates valuations", () => {
  const panel = fs.readFileSync(path.join(__dirname, "../components/studio/panels/CollectorCards.js"), "utf8");
  assert.match(panel, /no third-party imagery is embedded here/);
  assert.match(panel, /Naoyo Kimura/);
  assert.match(panel, /<ExternalLink href=\{museum\}/);
  assert.doesNotMatch(panel, /<img\b|<iframe\b|static\.courtyard\.io/);
  assert.match(panel, /not a live quote, appraisal or guaranteed sale price/);
  assert.match(panel, /<time dateTime=\{snapshot.snapshotDate\}/);
  assert.doesNotMatch(panel, /window\.ethereum|localStorage|\bfetch\(|XMLHttpRequest|WebSocket/);
});

test("server-rendered catalogue includes eleven cards, museum link, and no remote images", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { createRequire } = require("node:module");
  const { transformSync } = require("next/dist/build/swc");
  function loadComponent(filename) {
  const { code } = transformSync(fs.readFileSync(filename, "utf8"), {
    filename, jsc: { parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } }, module: { type: "commonjs" },
  });
  const component = { exports: {} };
  const localRequire = createRequire(filename);
  new Function("require", "module", "exports", code)(
    name => name.endsWith(".module.css") ? {} : name === "../Prose" ? loadComponent(localRequire.resolve(name)) : localRequire(name),
    component, component.exports
  );
  return component.exports;
  }
  const component = loadComponent(path.join(__dirname, "../components/studio/panels/CollectorCards.js"));
  const html = renderToStaticMarkup(React.createElement(component.default));
  assert.equal((html.match(/<li>/g) || []).length, 11);
  assert.match(html, /\$5,184\.10/);
  assert.match(html, /dateTime="2026-12-28"/i);
  assert.match(html, /www\.vangoghmuseum\.nl/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /<img\b|https:\/\/static\.courtyard\.io/);
});
