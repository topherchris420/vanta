// node scripts/bakeStudioSky.cjs
// Clear upper hemisphere at the studio's fixed afternoon sun. Share Ultra's
// atmospheric model without running its ray marches on the WebGL start path.
// The lake shader adds detailed clouds, land and the sub-texel solar disc.
const fs = require("node:fs");
const path = require("node:path");
const { DataUtils } = require("three");
const { createAtmosphere } = require("../lib/obscura/atmosphere");
const { sunDirection, panoramaYaw, SKY_MAP } = require("../lib/studio/daylight");

function bakeSky() {
  const { width, height } = SKY_MAP;
  const air = createAtmosphere({ haze: 2.2 });
  const elevation = Math.asin(sunDirection[1]);
  const bearing = Math.atan2(sunDirection[2], sunDirection[0]);
  const data = Buffer.alloc(width * height * 8);
  for (let y = 0; y < height; y++) {
    const up = (y + .5) / height * Math.PI / 2;
    for (let x = 0; x < width; x++) {
      const away = (x + .5) / width * 2 * Math.PI - panoramaYaw - bearing;
      // Convert nits to the scene's linear units before half-float packing.
      const light = air.radiance(up, away, elevation).map(value => value / 6000);
      const offset = (y * width + x) * 8;
      [...light, 1].forEach((v, i) => data.writeUInt16LE(DataUtils.toHalfFloat(v), offset + 2 * i));
    }
  }
  return data;
}

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, "../public/materials/studio", SKY_MAP.file), bakeSky());
}
module.exports = { bakeSky };
