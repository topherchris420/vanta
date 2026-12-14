const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const read = (file) => readFileSync(path.join(__dirname, "..", file));
const panel = read("components/studio/panels/SignalPatchboard.js").toString();
const map = read("public/studio/ontology/index.html").toString();
const graph = JSON.parse(map.match(/id="graph-data" type="application\/json">([^]*?)<\/script>/)[1]);
test("the brass lead opens the DRR study node and its studio cross-link", () => {
  const route = panel.match(/const MAP = "(.*?)"/)[1];
  const name = new URL(route, "https://mitpress.vercel.app").searchParams.get("focus");
  const study = panel.match(/const STUDY = "(.*?)"/)[1];
  assert.equal(graph.nodes.find((node) => node.name === name).url, study);
  assert.ok(graph.bridges.some(([from, to]) => from === "Deus sive Natura" && to === name));
  assert.ok(graph.edges.some(({src, dst}) => src === "Dynamic Resonance Rooting" && dst === name));
  assert.ok(graph.edges.some(({src, dst}) => src === "Dynamic Resonance Rooting" && dst.startsWith("Calibrated Resonance")));
});
test("the original cue is mono, under one second and below 12 percent peak", () => {
  const audio = read("public/studio/patch-answer.wav");
  assert.equal(audio.toString("ascii", 0, 4), "RIFF");
  assert.equal(audio.toString("ascii", 8, 12), "WAVE");
  assert.equal(audio.readUInt16LE(22), 1);
  assert.equal(audio.readUInt16LE(34), 16);
  assert.ok((audio.length - 44) / audio.readUInt32LE(28) < 1);
  let peak = 0;
  for (let offset = 44; offset < audio.length; offset += 2) peak = Math.max(peak, Math.abs(audio.readInt16LE(offset)));
  assert.ok(peak > 1000 && peak < 0.12 * 32768);
});
