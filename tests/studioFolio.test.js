const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const project = path.join(__dirname, "../games/folio/game");
const web = path.join(__dirname, "../public/studio/folio");
const html = fs.readFileSync(path.join(web, "game.html"), "utf8");

test("the computer opens the picture the browser can draw and walks on from a missing page", () => {
  const desktop = fs.readFileSync(path.join(__dirname, "../components/studio/Desktop.js"), "utf8");
  assert.match(desktop, /chooseSource\(navigator\.gpu\)/);
  assert.match(desktop, /src=\{SOURCES\[source\]\.src\}/);
  assert.match(desktop, /if \(!frame\.contentDocument\?\.querySelector\(SOURCES\[source\]\.marker\) && nextSource\(source\) !== source\)/);
  assert.match(desktop, /if \(event\.data === MESSAGES\.unsupported && source < PLAIN\)/);
  assert.doesNotMatch(desktop, /studio\/folio/);
  assert.match(desktop, /event\.origin !== window\.location\.origin \|\| event\.source !== frameRef\.current\?\.contentWindow/);
  assert.match(html, /<canvas id="canvas"/);
});

test("the studio's optional recording has a complete static WebGL build", () => {
  const config = JSON.parse(html.match(/const config = (\{.+\});/)[1]);
  assert.equal(config.executable, "game");
  for (const name of ["game.pck", "game.wasm"]) {
    assert.equal(fs.statSync(path.join(web, name)).size, config.fileSizes[name]);
  }
  for (const name of ["game.js", "game.audio.worklet.js", "game.audio.position.worklet.js", "NOTICES.txt"]) {
    assert.ok(fs.statSync(path.join(web, name)).size > 0);
  }
  assert.match(html, /noindex,nofollow/);
  assert.match(html, /getMissingFeatures\(\{threads:false\}\)/);
  assert.doesNotMatch(html, /<script[^>]*\bsrc=["']https?:/);
});

test("the game's entry and exit signals agree with its authoring shell", () => {
  const source = fs.readFileSync(path.join(project, "shell.html"), "utf8");
  for (const message of ["recording-ready", "recording-returned", "close-recording"]) {
    const line = `parent.postMessage("vanta:${message}", location.origin)`;
    assert.ok(source.includes(line));
    assert.ok(html.includes(line));
  }
});
