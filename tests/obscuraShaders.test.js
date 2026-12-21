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

test("the Frame uniform is as long as its struct", () => {
  const { FRAME_STRUCT, FRAME_BYTES } = require(path.join(directory, "common.js"));
  const members = [...FRAME_STRUCT.matchAll(/^\s*\w+:\s*(\w+),/gm)].map((m) => m[1]);
  const sizes = { mat4x4f: 64, vec4f: 16, vec4u: 16 };
  members.forEach((type) => assert.ok(type in sizes, `unexpected member type ${type}`));
  assert.equal(members.reduce((sum, type) => sum + sizes[type], 0), FRAME_BYTES);
});

// WGSL's reserved words (WGSL spec, "Reserved Words"): none can name a
// variable, a function, a parameter or a member.
const RESERVED = new Set(`NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become cast
catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval
constexpr constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern
external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline
instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil noexcept
noinline nointerpolation non_coherent noncoherent noperspective null nullptr of operator package packoffset partition pass
patch pixelfragment precise precision premerge priv protected pub public readonly ref regardless register reinterpret_cast
require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine super target
template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use using
varying virtual volatile wgsl where with writeonly yield`.split(/\s+/));

for (const { file, module } of modules) {
  const programs = Array.isArray(module.programs) ? module.programs : [module];
  programs.forEach((program, index) => {
    const label = `${file}${programs.length > 1 ? `#${index}` : ""}`;
    test(`${label} names nothing with a reserved word`, () => {
      const declared = [
        ...program.code.matchAll(/\b(?:var(?:<[^>]*>)?|let|const|fn)\s+([A-Za-z_]\w*)/g),
        // Parameters and struct members: `name: type`.
        ...program.code.matchAll(/\b([A-Za-z_]\w*)\s*:\s*(?:ptr|array|atomic|texture|sampler|vec|mat|[fiu]32|bool|[A-Z])/g),
      ].map((m) => m[1]);
      const clashes = [...new Set(declared.filter((name) => RESERVED.has(name)))];
      assert.deepEqual(clashes, []);
    });
  });
}

// Help's "Direct only" (and G) leaves the probes' diffuse light out of what
// the visitor sees, while the probes keep bouncing light among themselves,
// so switching back is immediate. frame.gi.w is that scale: 1 or 0.
test("Direct only scales the diffuse bounce of shaded surfaces, not of the probes", () => {
  const lighting = require(path.join(directory, "lighting.js")).code;
  const transparent = require(path.join(directory, "transparent.js")).code;
  const { INDIRECT_AT_HIT } = require(path.join(directory, "reflections.js"));
  const probes = require(path.join(directory, "probes.js")).code;
  assert.match(lighting, /s\.diffuse \* indirect \* frame\.gi\.w/);
  assert.match(transparent, /s\.diffuse \* indirect \* frame\.gi\.w/);
  assert.match(INDIRECT_AT_HIT, /frame\.gi\.w/);
  const probeHit = probes.slice(probes.indexOf("fn hitIndirect"), probes.indexOf("}", probes.indexOf("fn hitIndirect")));
  assert.doesNotMatch(probeHit, /frame\.gi\.w/);
});

// Steam and dust at night: a mote scatters the lamps' light as well as the
// sun's, each lamp falling off with the square of distance inside its
// range (the window the haze uses), forward-scattered toward the eye.
test("motes scatter the lamps' light as well as the sun's", () => {
  const fs = require("node:fs");
  const particles = require(path.join(directory, "particles.js"));
  assert.deepEqual(particles.bindings, [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3]]);
  assert.match(particles.code, /@group\(1\) @binding\(3\) var<storage, read> lights: array<Light>;/);
  assert.match(particles.code, /for \(var i = 0u; i < frame\.counts\.x; i\+\+\)/);
  assert.match(particles.code, /henyeyGreenstein\(dot\(toLight \/ sqrt\(d2\), forward\), ANISOTROPY\)/);
  assert.match(particles.code, /let lit = frame\.sunRadiance\.rgb \* sunVisibility\(centre\) \* henyeyGreenstein\(dot\(frame\.sunDir\.xyz, forward\), ANISOTROPY\) \+ lampLight\(centre, forward\);/);
  const pass = fs.readFileSync(path.join(__dirname, "../lib/obscura/passes/particles.js"), "utf8");
  assert.match(pass, /update\(data, shadow, lights\)/);
  const engine = fs.readFileSync(path.join(__dirname, "../lib/obscura/index.js"), "utf8");
  assert.match(engine, /this\.particles\.update\(bridge\.particles\?\.\(\) \?\? null, this\.shadow, this\.sync\.lightBuffer\)/);
});
