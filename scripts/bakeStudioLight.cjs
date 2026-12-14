// Rebake the studio's light. With the current /studio build running:
//   node scripts/bakeStudioLight.cjs http://localhost:3000
// 1. exportStudioLight.cjs reads the triangles, materials and lights from the
//    browser's own scene.
// 2. Blender Cycles path-traces the shell and floor lightmaps
//    (bakeStudioLight.py) and lays out the sky for Godot.
// 3. Godot rebuilds the scene (godot-light/build.gd) and its editor bakes a
//    LightmapGI, whose probes light everything that moves or isn't charted.
// 4. godotProbesToGrid.py resamples those probes into daylight.bin and checks
//    them against the Cycles floor.
// BLENDER_PYTHON is a Python with the bpy, Pillow and SciPy modules (or set
// BLENDER to a Blender binary); GODOT is a Godot 4.5 editor binary. Godot
// needs a display and Vulkan: under Linux without a GPU, run it through
// xvfb-run with lavapipe (VK_ICD_FILENAMES), as below.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const origin = process.argv[2] || "http://localhost:3000";
const samples = process.argv[3] || "192";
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
  python(path.join(__dirname, "bakeStudioLight.py"), folder, publicDir, samples);

  const godot = process.env.GODOT || "godot";
  const project = path.join(__dirname, "godot-light");
  run(godot, ["--headless", "--path", project, "--script", "build.gd", "--", folder]);
  const display = process.env.DISPLAY ? [] : ["xvfb-run", "-a", "-s", "-screen 0 1600x1000x24"];
  const editor = [...display, godot, "--editor", "--path", project];
  run(editor[0], editor.slice(1), { env: { ...process.env, STUDIO_LIGHT: folder } });

  python(path.join(__dirname, "godotProbesToGrid.py"), folder, publicDir);
  for (const generated of ["studio.scn", "studio.lmbake", "studio.exr"]) {
    fs.rmSync(path.join(project, generated), { force: true });
  }
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
