// Optional file:// edition, made from the same components as the site.
// Needs esbuild on the build machine only. See docs/autopoiesis.md.
const path = require("node:path");
const fs = require("node:fs");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "../..");
const out = process.argv[2];
if (!out) throw new Error("Give the destination HTML file as the first argument.");
const file = (p) => fs.readFileSync(path.resolve(root, p));
const uri = (p, type) => "data:" + type + ";base64," + file(p).toString("base64");
const initial = process.argv[3] === "x" ? "x" : "ix";
const assets = {
  // The screening master may sit beside the HTML. The soundtrack is
  // embedded so its five readings still work without the companion movie.
  film: initial === "x" ? {
    movie: "./Between%20Two%20Ears.mp4",
    poster: uri("public/autopoiesis/between-two-ears.webp", "image/webp"),
    sound: uri("public/autopoiesis/between-two-ears.m4a", "audio/mp4"),
    captions: uri("public/autopoiesis/between-two-ears.vtt", "text/vtt"),
  } : null,
  Rosin: uri("public/autopoiesis/Rosin.wav", "audio/wav"),
  prints: [1,2,3,4,5].map(n => uri("public/autopoiesis/string-" + n + ".webp", "image/webp")),
  image: uri("public/autopoiesis/after-you.webp", "image/webp"),
  Mouth: uri("public/autopoiesis/Mouth.wav", "audio/wav"),
  Petiole: uri("public/autopoiesis/Petiole.wav", "audio/wav"),
};
const result = esbuild.buildSync({
  absWorkingDir: root,
  stdin: {
    contents: [
      'import { createRoot } from "react-dom/client";',
      'import Collection from "./components/autopoiesis/Collection";',
      'import styles from "./styles/Autopoiesis.module.css";',
      'createRoot(document.getElementById("page")).render(<main className={styles.page}><Collection assets={assets} initial={initial} /></main>);',
    ].join("\n"),
    resolveDir: root,
    loader: "jsx",
  },
  loader: { ".js": "jsx", ".module.css": "local-css" },
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  bundle: true, minify: true, write: false, legalComments: "inline",
  target: ["chrome110", "safari16.4", "firefox121"],
  outdir: "build",
});
const output = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const font = (family, id, range) => "@font-face{font-family:'" + family + "';font-weight:" + range
  + ";font-display:swap;src:url(" + uri("styles/fonts/" + id + "-latin.woff2", "font/woff2") + ") format('woff2')}";
const notices = [
  "node_modules/react/LICENSE", "node_modules/react-dom/LICENSE", "node_modules/scheduler/LICENSE",
  "node_modules/three/LICENSE", "styles/fonts/syne-OFL.txt", "styles/fonts/space-grotesk-OFL.txt",
].map((p) => p + "\n" + file(p).toString()).join("\n\n");
const html = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  initial === "x" ? '<title>The Fifth String · Autopoiesis X</title>' : '<title>Autopoiesis · Studies in Recursive Expression</title>',
  "<style>", font("Syne", "syne", "600 800"), font("Space Grotesk", "space-grotesk", "400 600"),
  file("styles/globals.css").toString(), output(".css"), "</style></head>",
  '<body><div id="page"></div><noscript>Open the printed score or enable JavaScript to play.</noscript>',
  "<!-- Third-party notices\n", notices.replaceAll("-->", "-- >"), "\n-->",
  "<script>const initial=" + JSON.stringify(initial) + ", assets=" + JSON.stringify(assets) + ";\n",
  output(".js").replace(/<\/script/gi, "<\\/script"), "</script></body></html>",
].join("\n");
fs.writeFileSync(out, html);
console.log("Offline edition", Buffer.byteLength(html), "bytes");
