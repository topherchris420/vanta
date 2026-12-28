const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const practice = require("../data/practice");
const { buildStudioContent } = require("../lib/studio/content");
const { cabinet, collection } = require("../lib/studio/collectorCabinet");
const nav = require("../lib/studio/navigation");
const content = buildStudioContent({ practice });
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("the Library's personal exhibit uses one real collection link and is reachable", () => {
  const o = content.layout.objects.find(x => x.id === "collector-cabinet");
  assert.equal(o.room, "writing");
  assert.equal(o.unlisted, undefined);
  assert.deepEqual(o.collection, collection);
  assert.equal(collection.href, "https://courtyard.io/user/vers3dynamics/collection");
  assert.equal(content.live.some(x => x.id === o.id), false);
  assert.equal(content.tour.some(x => x.object === o.id), false);
  const collider = content.layout.furniture.find(x => x.name === o.id);
  assert.deepEqual(collider.x, [cabinet.x-cabinet.size/2, cabinet.x+cabinet.size/2]);
  assert.deepEqual(collider.z, [cabinet.z-cabinet.size/2, cabinet.z+cabinet.size/2]);
  assert.ok(nav.isBlocked(cabinet.x, cabinet.z, content.layout.studio.playerRadius, content.layout.colliders));
  assert.ok(!nav.isBlocked(...o.stand, content.layout.studio.playerRadius, content.layout.colliders));
  assert.ok(nav.hasLineOfSight(...o.stand, o.anchor[0], o.anchor[2], content.layout.colliders));
});

test("the symbolic cabinet has no wallet or background network logic, explicit external link", () => {
  const data = read("lib/studio/collectorCabinet.js");
  const scene = read("lib/studio/scene/rooms.js");
  const panel = read("components/studio/panels/ObjectPanel.js");
  const prose = read("components/studio/Prose.js");
  assert.doesNotMatch(data, /\bfetch\(|XMLHttpRequest|WebSocket|window\.ethereum|localStorage/);
  assert.match(scene, /symbolic exhibit, not a replica of a particular card/);
  assert.match(scene, /addVitrine\(ctx, \[c\.x, c\.z\]/);
  assert.match(panel, /ExternalLink className=\{styles\.primary\} href=\{object\.collection\.href\}/);
  assert.match(panel, /no wallet connection or trading tools/);
  assert.match(prose, /target=\{external \? "_blank" : undefined\}/);
  assert.match(prose, /rel=\{external \? "noopener noreferrer" : undefined\}/);
  assert.match(read("README.md"), /https:\/\/courtyard\.io\/user\/vers3dynamics\/collection/);
});
