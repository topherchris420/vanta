// Write the exhibition copy alongside the other public Study X materials.
// Audio in all three versions must be an unchanged copy of the original AAC.
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");

if (!process.argv[2]) throw Error("Supply a rendered screening master");
const exe = process.env.FFMPEG || "ffmpeg";
const src = path.resolve(process.argv[2]);
const root = path.resolve(__dirname, "../../../public/autopoiesis");
const file = path.join(root, "between-two-ears.mp4");
const audio = path.join(root, "between-two-ears.m4a");
const still = path.join(root, "between-two-ears.webp");
const run = (args, stdio = "inherit") => execFileSync(
  exe, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args],
  { stdio, maxBuffer: 8e6 },
);
if (!process.argv.includes("--check")) {
  assert.notEqual(src, file);
  run(["-ss", "41.45", "-i", src, "-frames:v", "1", "-vf", "scale=1440:810:flags=lanczos",
    "-c:v", "libwebp", "-quality", "90", still]);
  run(["-i", src, "-map", "0:a:0", "-vn", "-c:a", "copy", "-movflags", "+faststart", audio]);
  const video = [
    "-i", src, "-map", "0:v:0", "-vf", "scale=1280:720:flags=lanczos,format=yuv420p",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-c:v", "libx264", "-preset", "medium", "-threads", "4", "-g", "96",
    "-b:v", "1880k", "-passlogfile", path.join(path.dirname(src), "fifth-site"),
  ];
  run([...video, "-pass", "1", "-an", "-f", "null", "-"]);
  run([...video, "-pass", "2", "-map", "0:a:0", "-c:a", "copy", "-movflags", "+faststart", file]);
}

const packets = (name) => run(["-i", name, "-map", "0:a:0", "-c:a", "copy", "-f", "adts", "-"], "pipe");
const reference = packets(src);
for (const name of [file, audio]) {
  const track = packets(name);
  assert.ok(reference.equals(track), "The music changed in " + name);
  console.log(path.basename(name), fs.statSync(name).size, "bytes,", track.length, "bytes of matched AAC");
}
run(["-xerror", "-i", file, "-f", "null", "-"]);
