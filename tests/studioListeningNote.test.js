const assert = require("node:assert/strict");
const test = require("node:test");
const { LISTENING_LINES, LISTENING_INITIALS } = require("../lib/studio/listeningNote");

test("the six visible lines encode the disclosed word, without punctuation tricks", () => {
  assert.equal(LISTENING_LINES.length, 6);
  assert.equal(new Set(LISTENING_LINES).size, 6);
  assert.ok(LISTENING_LINES.every((line) => /^[A-Z]/.test(line) && line === line.trim()));
  assert.equal(LISTENING_LINES.map((line) => line[0]).join(""), "LISTEN");
  assert.equal(LISTENING_INITIALS.join(""), "LISTEN");
});
