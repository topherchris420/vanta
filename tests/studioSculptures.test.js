const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const path = require("node:path");
const { experiments } = require("../data/experiments");
const { channels } = require("../data/practice");
const { cabinet, plinths, galleryObjects } = require("../lib/studio/gallery");
const { FURNITURE, OBJECTS } = require("../lib/studio/layout");

test("every hanging has a separate sculpture and every base occupies walkable-room space", () => {
  const art = channels.find(c => c.id === "art").artifact.panels;
  for (const [panel] of art.entries()) {
    assert.equal(plinths.filter(p => p.panel === panel).length, 1);
    assert.ok(OBJECTS.some(o => o.kind === "artwork" && o.ref.panel === panel));
  }
  for (const item of galleryObjects) {
    const [x, , z] = item.anchor;
    assert.equal(item.kind, "sculpture");
    const footprint = FURNITURE.find(f => f.name === item.id);
    assert.ok(footprint && footprint.x[0] < x && footprint.x[1] > x && footprint.z[0] < z && footprint.z[1] > z);
    assert.ok(!FURNITURE.some(other => other !== footprint &&
      other.x[1] > footprint.x[0] && other.x[0] < footprint.x[1] &&
      other.z[1] > footprint.z[0] && other.z[0] < footprint.z[1]));
  }
});

test("the cabinet covers all open experiments, companions, scores and screenings", () => {
  assert.equal(new Set(cabinet.map(study => study.form)).size, cabinet.length);
  for (const {href, companion} of experiments) {
    assert.ok(cabinet.some(study => study.href.split("#")[0] === href), href);
    if (companion) assert.ok(cabinet.some(study => study.href === companion.href));
  }
  for (const { form, href, title, action } of cabinet) {
    assert.ok(form && title && action);
    assert.ok(existsSync(path.join(__dirname, "../pages", href.split("#")[0] + ".js")), href);
  }
  assert.ok(cabinet.some(item => item.href === "/held-note"));
  assert.deepEqual(cabinet.filter(item => item.film).map(item => item.href),
    ["/autopoiesis#viii", "/autopoiesis#ix", "/autopoiesis#x"]);
});
