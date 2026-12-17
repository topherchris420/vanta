// Run against a current /studio build. Rebuild the Cycles shell and floor
// by default. Pass --reuse-surfaces to retain the existing surface detail
// and regenerate the JavaScript transport, visibility and reflection data.
//   node scripts/bakeStudioLight.cjs http://localhost:3000 --reuse-surfaces
// BLENDER_PYTHON can name a Python with bpy, Pillow and SciPy installed.
// CHROMIUM_PATH can name a Chromium binary for Playwright.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const origin = process.argv[2] || "http://localhost:3000";
const reuse = process.argv.includes("--reuse-surfaces");
const samples = reuse ? null : process.argv[3] || "256";
const root = path.resolve(__dirname, "..");
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "studio-light-"));
const publicDir = path.join(root, "public");

function run(command, args, options = {}) {
  console.log(`\n$ ${[command, ...args].join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} exited with ${result.status}`);
}

function python(script, ...args) {
  if (process.env.BLENDER_PYTHON) return run(process.env.BLENDER_PYTHON, [script, "--", ...args]);
  const blender = process.env.BLENDER || "blender";
  return run(blender, ["-b", "--factory-startup", "--python-exit-code", "1", "--python", script, "--", ...args]);
}

try {
  run(process.execPath, [path.join(__dirname, "exportStudioLight.cjs"), origin, folder]);
  if (!reuse) python(path.join(__dirname, "bakeStudioLight.py"), folder, publicDir, samples);
  run(process.execPath, [path.join(__dirname, "bakeStudioTransport.cjs"), folder]);
  run(process.execPath, [path.join(__dirname, "bakeStudioVisibility.cjs"), folder]);
  run(process.execPath, [path.join(__dirname, "bakeStudioReflections.cjs"), origin]);
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
