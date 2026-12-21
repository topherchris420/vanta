const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const studio = path.join(__dirname, "../public/studio");

test("studio comparison stills provide aligned 16:9 captures at both advertised resolutions", () => {
  for (const light of ["day", "night"]) {
    for (const [suffix, width, height, maxBytes] of [["", 1600, 900, 425_000], ["-960", 960, 540, 200_000]]) {
      const asset = `window-${light}${suffix}.webp`;
      const bytes = readFileSync(path.join(studio, asset));
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF", asset);
      // These static stills use lossy WebP (VP8 key frames).
      assert.equal(bytes.toString("ascii", 8, 16), "WEBPVP8 ", asset);
      assert.equal(bytes.readUIntLE(23, 3), 0x2a019d, asset);
      assert.deepEqual([bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff], [width, height], asset);
      assert.ok(bytes.length <= maxBytes, `${asset} must not exceed ${maxBytes} bytes`);
    }
  }
});
