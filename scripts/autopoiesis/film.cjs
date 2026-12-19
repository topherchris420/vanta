// Optional film recorder. Local assets only. Pass a new .jpg for the contact
// sheet, or a new .mp4 for the full performance with its own stereo mix.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const esbuild = require("esbuild");
const { chromium } = require("playwright");

async function record() {
  const filename = process.argv[2];
  if (!filename || !/\.(mp4|jpg)$/i.test(filename)) throw Error("Provide an .mp4 or .jpg destination");
  const proof = /\.jpg$/i.test(filename);
  const output = path.resolve(filename);
  const sound = output.slice(0, -4) + ".wav";
  if (fs.existsSync(output) || (!proof && fs.existsSync(sound))) throw Error("Choose an unused filename");
  const code = esbuild.buildSync({
    entryPoints: [path.join(__dirname, "walk.js")],
    bundle: true, write: false,
  });
  const read = (name) => fs.readFileSync(path.resolve(__dirname, "../../public/autopoiesis", name), "base64");
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.abort());
    await page.addScriptTag({ content: code.outputFiles[0].text });
    await page.evaluate((assets) => window.prepare(assets), {
      plate: read("after-you.webp"),
      reels: { Mouth: read("Mouth.wav"), Petiole: read("Petiole.wav") },
      width: proof ? 800 : 1920, height: proof ? 450 : 1080,
    });
    if (proof) {
      const data = await page.evaluate(() => window.projection.proof());
      fs.writeFileSync(output, Buffer.from(data, "base64"), { flag: "wx" });
      return;
    }
    const { fps, frames, audio } = await page.evaluate(() => ({
      fps: window.projection.fps, frames: window.projection.frames,
      audio: window.projection.soundtrack(),
    }));
    fs.writeFileSync(sound, Buffer.from(audio, "base64"), { flag: "wx" });
    const enc = spawn(process.env.FFMPEG || "ffmpeg", [
      "-n", "-v", "error", "-f", "image2pipe", "-framerate", String(fps), "-vcodec", "mjpeg",
      "-i", "pipe:0", "-i", sound, "-c:v", "libx264", "-crf", "16", "-threads", "4",
      "-preset", "fast", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
      "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
      "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart",
      "-metadata", "title=After You · A walk for two cards",
      "-metadata", "artist=Vers3Dynamics · Direction by Christopher Woodyard · Score and film by Codex",
      output,
    ], { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] });
    let error;
    enc.stdin.on("error", (err) => { error = err; });
    enc.on("error", (err) => { error = err; });
    const done = new Promise((resolve) => enc.once("close", resolve));
    try {
      for (let i = 0; i < frames; i++) {
        if (error || enc.exitCode != null) throw error || Error("Encoder stopped");
        const data = await page.evaluate((j) => window.projection.frame(j), i);
        if (!data) throw Error("No picture at frame " + i);
        if (!enc.stdin.write(Buffer.from(data, "base64"))) await once(enc.stdin, "drain");
        if (i % 90 === 0) console.log(i / fps, "s /", frames / fps, "s");
      }
    } finally {
      enc.stdin.end();
    }
    if (await done !== 0 || error) throw error || Error("Film encoding failed");
    console.log(frames, "frames,", fs.statSync(output).size, "bytes");
  } finally {
    await browser.close();
  }
}

record().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
