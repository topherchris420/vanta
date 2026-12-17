const assert = require("node:assert/strict");
const { readdirSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

// Every WGSL module the engine compiles. Each exports
// { code, entryPoints: [{ stage, name }], bindings: [[group, binding], ...] }.
const directory = path.join(__dirname, "../lib/obscura/shaders");
const modules = readdirSync(directory)
  .filter((file) => file.endsWith(".js") && file !== "common.js")
  .map((file) => ({ file, module: require(path.join(directory, file)) }))
  // Helper modules (the sky, the BRDF) export WGSL pieces, not programs; the
  // programs that include them are checked here.
  .filter(({ module }) => module.code || module.programs);

test("there are shader modules to check", () => {
  assert.ok(modules.length >= 1);
});

for (const { file, module } of modules) {
  const programs = Array.isArray(module.programs) ? module.programs : [module];
  programs.forEach((program, index) => {
    const label = `${file}${programs.length > 1 ? `#${index}` : ""}`;

    test(`${label} declares each entry point it names`, () => {
      assert.ok(program.entryPoints.length > 0);
      for (const { stage, name } of program.entryPoints) {
        const pattern = new RegExp(`@${stage}(\\s+@workgroup_size\\([^)]*\\))?\\s+fn\\s+${name}\\s*\\(`);
        assert.match(program.code, pattern, `${stage} ${name}`);
      }
    });

    test(`${label} declares each binding exactly once`, () => {
      const found = [...program.code.matchAll(/@group\((\d+)\)\s*@binding\((\d+)\)/g)].map((m) => `${m[1]}:${m[2]}`);
      assert.equal(new Set(found).size, found.length, `duplicate bindings in ${found}`);
      const declared = program.bindings.map(([g, b]) => `${g}:${b}`).sort();
      assert.deepEqual([...found].sort(), declared);
    });

    test(`${label} defines each function once`, () => {
      const names = [...program.code.matchAll(/\bfn\s+([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]);
      const seen = new Set();
      for (const name of names) {
        assert.ok(!seen.has(name), `${name} is defined twice`);
        seen.add(name);
      }
    });
  });
}
