const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const sharp = require("sharp");
const { Vector3 } = require("three");
const { sunDirection, panoramaYaw } = require("../lib/studio/daylight");
const { OBJECTS } = require("../lib/studio/layout");

const lights = [new Vector3(...sunDirection), new Vector3(-.234, .118, -1).normalize()];

test("the shipped alpine strip keeps land and sky separate at both light bearings", async () => {
  const { data, info } = await sharp(path.join(__dirname, "../public/materials/studio/alpine-lake.webp"))
    .raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [4096, 768, 4]);
  const scale = info.width / (2 * Math.PI);
  const alpha = (x, y) => data[4 * ((info.height - 1 - y) * info.width + x) + 3];
  for (const dir of lights) {
    const x = Math.floor((Math.atan2(dir.z, dir.x) + panoramaYaw) * scale + info.width) % info.width;
    const y = Math.floor(Math.asin(dir.y) * scale);
    assert.equal(alpha(x, 0), 128, "solid shore at lake level");
    assert.equal(alpha(x, y), 255, "clear sky at the centre of the disc");
  }
});

test("the seat sees both lights through the open part of the north pane", () => {
  const north = OBJECTS.find(o => o.id === "north-window");
  assert.equal(north.unlisted, true);
  assert.notDeepEqual(north.view, north.seatView);
  const eye = new Vector3(...north.seatView.eye);
  const forward = new Vector3(...north.seatView.look).sub(eye).normalize();
  for (const dir of lights) {
    const atGlass = eye.clone().addScaledVector(dir, (-9.2 - eye.z) / dir.z);
    assert.ok(atGlass.x > 1.31 && atGlass.x < 2.25, "clear of the frame and mullion");
    assert.ok(atGlass.y > .44 && atGlass.y < 2.53, "clear of the transoms");
    assert.ok(dir.angleTo(forward) < 16 * Math.PI / 180, "inside the narrow view");
  }
});

test("the local HDR sky preserves linear highlights on the studio sun bearing", () => {
  const { readFileSync } = require("node:fs");
  const { DataUtils } = require("three");
  const { SKY_MAP: { width, height, file } } = require("../lib/studio/daylight");
  const { bakeSky } = require("../scripts/bakeStudioSky.cjs");
  const data = readFileSync(path.join(__dirname, "../public/materials/studio", file));
  assert.equal(data.length, width * height * 8);
  assert.deepEqual(data, bakeSky());
  const rgb = (x, y) => [0, 1, 2].map(c =>
    DataUtils.fromHalfFloat(data.readUInt16LE((y * width + x) * 8 + c * 2)));
  const sun = lights[0];
  const x = Math.floor(width * (1 + (Math.atan2(sun.z, sun.x) + panoramaYaw) / (2 * Math.PI))) % width;
  const y = Math.floor(height * Math.asin(sun.y) * 2 / Math.PI);
  const warm = rgb(x, y);
  const blue = rgb(x, height - 1);
  assert.ok(warm[0] > 1 && warm[0] > 3 * rgb((x + width / 2) % width, y)[0]);
  assert.ok(blue[0] > 0 && blue[0] < blue[2] && blue[2] < 1);
});
