const { test } = require("node:test");
const assert = require("node:assert/strict");
const { orbitLayout } = require("../lib/research/orbitLayout");
const nodes = Array.from({ length: 60 }, (_, i) => ({ id: "n"+i, type: i<4 ? "Paper":"Concept" }));
const original = { nodes, edges:[{source:"n52",target:"n59"},{source:nodes[58],target:nodes[52]},{source:"unknown",target:"n52"},{source:"n0",target:"n1"}] };

test("the star chart is deterministic, bounded and shows only original edges", () => {
  const prior = JSON.stringify(original);
  const chart = orbitLayout(original,"n52");
  assert.deepEqual(chart, orbitLayout(original,"n52"));
  assert.deepEqual(chart, orbitLayout({nodes:[...nodes].reverse(), edges:original.edges},"n52"));
  assert.equal(chart.points.length,44);
  assert.equal(new Set(chart.points.map(({node})=>node.id)).size,44);
  assert.deepEqual(chart.points[0],{node:nodes[52], x:320,y:195});
  assert.ok(chart.edges.some(({source,target}) => source==="n58" && target==="n52"));
  assert.ok(chart.edges.some(({source,target}) => source==="n52" && target==="n59"));
  assert.ok(chart.edges.every((edge) => original.edges.some(({source,target}) =>
    (source.id??source)===edge.source && (target.id??target)===edge.target
  )));
  assert.equal(JSON.stringify(original),prior);
});

test("no results produce no fabricated star, and an absent selection safely defaults", () => {
  assert.deepEqual(orbitLayout({nodes:[],edges:[]},"missing"),{points:[],edges:[]});
  assert.equal(orbitLayout(original,"missing",2).points[0].node.id,"n0");
});
