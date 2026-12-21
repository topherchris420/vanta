const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// An <output> can take a label, so a <label> wrapped around a readout and
// its slider names the readout, and the slider is left without a name. A
// label that holds an <output> has to say which control it is for.
const root = path.join(__dirname, "..", "components", "studio");
const files = fs.readdirSync(root, { recursive: true }).filter((file) => file.endsWith(".js"));

test("a label holding a readout names its control, not the readout", () => {
  let seen = 0;
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    for (const [label] of source.matchAll(/<label\b[\s\S]*?<\/label>/g)) {
      if (!label.includes("<output")) continue;
      seen += 1;
      const target = label.match(/^<label\b[^>]*?\bhtmlFor=(?:"([^"]+)"|\{(\w+)\})/);
      assert.ok(target, `${file}: ${label.slice(0, 120)}`);
      const id = target[1] ? `id="${target[1]}"` : `id={${target[2]}}`;
      assert.ok(source.includes(id), `${file}: a control has ${id}`);
    }
  }
  assert.ok(seen >= 5, `the labels are found (${seen})`);
});
