// Regenerate the static game in a staging directory, then copy a complete set.
// Use GODOT to point at a specific binary. Existing projects and templates
// elsewhere in the repository are never used or modified.
import { mkdirSync, copyFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL(".", import.meta.url));
const run = (...args) => {
  const result = spawnSync(process.env.GODOT || "godot", args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Godot stopped during ${args.join(" ")}`);
};
const stage = path.join(root, "web");
const out = path.resolve(root, "../../public/studio/folio");
const files = [
  "game.html", "game.js", "game.wasm", "game.pck",
  "game.audio.worklet.js", "game.audio.position.worklet.js",
];
mkdirSync(stage, { recursive: true });
run("--headless", "--path", "game", "--import");
for (const check of ["voyage", "guided"]) {
  run("--headless", "--path", "game", "--script", `../probes/${check}.gd`);
}
if (!process.argv.includes("--check")) {
  run("--headless", "--path", "game", "--export-release", "Web", "../web/game.html");
  const shell = readFileSync(path.join(stage, "game.html"), "utf8");
  const sizes = JSON.parse(shell.match(/const config = (\{.+\});/)[1]).fileSizes;
  for (const file of files) {
    const size = statSync(path.join(stage, file)).size;
    if (size < 1 || (file in sizes && size !== sizes[file])) throw new Error(`Invalid export of ${file}`);
  }
  mkdirSync(out, { recursive: true });
  for (const file of files) {
    if (file === "game.html") writeFileSync(path.join(out, file), shell.trimEnd() + "\n");
    else copyFileSync(path.join(stage, file), path.join(out, file));
  }
  console.log("Studio recording exported. Keep NOTICES.txt alongside these files.");
}
