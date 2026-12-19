// Printing plate for After You. Browser Canvas 2D, no source photographs.
// The two impressions share a carved contour. The inking differs on each pull.
const { shapes, centres } = require("../../lib/autopoiesis/folds");

function printPlate(canvas, size = 1800) {
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  g.scale(size / 1000, size / 1000);
  const paper = "#f4ead0", chalk = "#fff9e5", ink = "#161923", soot = "#151518";
  const indigo = "#0a235d", blue = "#1240b8", cyan = "#008b96", turquoise = "#59c3b1";
  const carmine = "#b21a1e", hot = "#f33518", gold = "#e99a15", straw = "#f6dc61";
  let seed = 73124;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const between = (a, b) => a + (b - a) * rnd();
  const pick = (items) => items[Math.floor(rnd() * items.length)];
  const mix = (a, b, u) => [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
  const line = (points) => {
    const d = new Path2D();
    points.forEach((p, i) => i ? d.lineTo(...p) : d.moveTo(...p));
    return d;
  };
  const polygon = (points) => {
    const d = line(points);
    d.closePath();
    return d;
  };
  const outline = (d) => typeof d === "string" ? new Path2D(d) : d;
  function fill(d, colour, opacity = 1) {
    g.globalAlpha = opacity;
    g.fillStyle = colour;
    g.fill(outline(d));
    g.globalAlpha = 1;
  }
  function stroke(d, colour, width, opacity = 1) {
    g.globalAlpha = opacity;
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.stroke(outline(d));
    g.globalAlpha = 1;
  }
  function clip(d, draw) {
    g.save();
    g.clip(outline(d));
    draw();
    g.restore();
  }
  function spot(x, y, rx, ry, colour, opacity = 1, angle = 0) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    fill(p, colour, opacity);
  }
  function wash(d, from, to, colours) {
    const paint = g.createLinearGradient(...from, ...to);
    colours.forEach((c, i) => paint.addColorStop(i / (colours.length - 1), c));
    fill(d, paint);
  }

  // Each stick leaves its own bundle of short broken parallel tracks.
  function stick(d, colours, width, density = 1) {
    const path = outline(d);
    g.save();
    for (let j = 0; j < Math.max(5, Math.ceil(3.7 * width * density)); j++) {
      const r = (rnd() + rnd() - 1) * width * 0.78;
      const phi = 6.283 * rnd();
      g.save();
      g.translate(r * Math.cos(phi), r * Math.sin(phi));
      if (j % 4) {
        g.setLineDash([between(0.5, 2.3), between(0.4, 3), between(1, 11), between(1, 5)]);
        g.lineDashOffset = rnd() * 20;
      } else {
        g.setLineDash([between(6, 28), between(6, 71)]);
      }
      stroke(path, pick(colours), between(0.28, 1.7), between(0.31, 0.97));
      g.restore();
    }
    g.restore();
  }
  function dust(x, y, w, h, colours, count, max = 1.5) {
    for (let i = 0; i < count; i++) {
      const a = (rnd() + rnd() - 1) * w;
      const b = (rnd() + rnd() - 1) * h;
      const r = between(0.11, max);
      spot(x + a, y + b, r, r * between(0.21, 1.34), pick(colours), rnd() * 0.93, rnd() * 3);
    }
  }
  // Knife load follows a bent spine. The paint separates into ridges
  // at each end. No two bristles carry exactly the same length of colour.
  function knife(curve, width, colours) {
    const [x, y, u, v, j, k, a, b] = curve;
    const magnitude = Math.hypot(a - x, b - y);
    const nx = (y - b) / magnitude, ny = (a - x) / magnitude;
    const at = (t, n) => {
      const s = 1 - t;
      return [
        s ** 3 * x + 3 * t * s * s * u + 3 * t * t * s * j + t ** 3 * a + n * nx,
        s ** 3 * y + 3 * t * s * s * v + 3 * t * t * s * k + t ** 3 * b + n * ny,
      ];
    };
    for (let i = 0; i < width * 2.8 + 18; i++) {
      const r = between(-0.5, 0.5);
      const start = rnd() ** 4 * 0.32 + r * 0.105, end = 1 - rnd() ** 4 * 0.36 - r * 0.14;
      const path = [];
      const tip = between(0.27, 0.94), flare = between(0.03, 0.64);
      for (let t = start; t <= end; t += 0.018) {
        const n = r * width * (tip + Math.sin(t * Math.PI) * flare);
        path.push(at(t, n + between(-0.44, 0.44)));
      }
      stroke(line(path), pick(colours), i < width ? between(1, 6.4) : between(0.2, 1.04), between(0.52, 1));
    }
  }

  function eye(x, y, radius, tint, bright, reverse) {
    g.save();
    g.translate(x, y);
    g.rotate(reverse ? 0.37 : -0.31);
    g.scale(radius, radius);
    const lid = "M-76 3 Q-17 -74 69 -8 Q3 56 -76 3Z";
    wash(lid, [-34, -32], [5, 21], ["#d5c0a2", chalk, paper]);
    clip(lid, () => {
      spot(6, 0, 39, 42, tint);
      for (let i = 0; i < 280; i++) {
        const a = rnd() * 6.283;
        const dx = Math.sin(a), dy = Math.cos(a);
        stroke(line([[6 + 19 * dx, 19 * dy], [6 + 39 * dx, 38 * dy]]),
          pick([hot, bright, chalk, ink, gold]), between(0.3, 1.4), between(0.3, 0.83));
      }
      spot(8, 3, 23, 26, ink);
      spot(9, 5, reverse ? 6 : 16, reverse ? 8 : 18, chalk);
      spot(1, -9, 3.8, 3.3, chalk);
      dust(6, 6, 40, 40, [ink, chalk, tint], 110);
    });
    stick(lid, [ink, soot, tint], 6);
    stick("M-72 11 Q-29 54 42 18", [bright, tint, ink], 5);
    stick("M-79 3 Q-12 -74 73 -11 L111 -18", [ink, ink, soot], 5);
    fill("M-80 -1 Q-23 -76 63 -13 Q-16 -57 -66 6Z", ink);
    stroke("M-72 -9 Q-35 -63 21 -43", ink, 1.1);
    g.restore();
  }

  function portrait(reverse) {
    const deep = reverse ? "#721626" : indigo;
    const strong = reverse ? carmine : blue;
    const mid = reverse ? "#f8521e" : cyan;
    const light = reverse ? "#f89719" : turquoise;
    const shadow = reverse ? "#bb6334" : "#477389";
    const opposite = reverse ? indigo : carmine;
    const arc = "M52 622 C-18 402 54 133 236 83 Q348 40 472 101 L670 137 L518 185 C315 293 199 385 185 669Z";
    wash(arc, [31, 296], [463, 99], [deep, strong, mid, strong, deep]);
    clip(arc, () => {
      for (let i = 0; i < 41; i++) {
        const m = i * 3.2;
        knife([55 + m, 599 - m, -10 + m, 342 - m, 134 + m, 22 + m, 456 + m, 123 - m / 2], 12,
          [deep, strong, mid, strong, i % 7 ? shadow : light]);
      }
    });
    knife([40, 432, 50, 202, 132, 88, 353, 42], 27, [deep, ink, strong, mid]);
    knife([45, 306, 118, 58, 362, 65, 476, 93], 33, [strong, mid, deep, strong, light]);
    knife([54, 261, 187, 89, 394, 83, 578, 160], 29, [deep, strong, mid, ink]);
    knife([70, 466, 50, 287, 225, 105, 312, 85], 19, [strong, deep, light, mid]);
    knife([80, 462, 129, 326, 104, 281, 251, 119], 19, [light, gold, strong]);
    stick("M45 514 C6 175 274 9 505 92 L673 152", [ink, ink, deep], 9);
    dust(131, 168, 126, 142, [ink, strong, mid], 730);
    dust(53, 475, 57, 189, [ink, deep, mid], 440);
    // The pale profile is also the other sitter's shoulder.
    const cheek = "M134 249 Q187 138 336 130 Q411 125 484 164 L536 234 L445 381 L349 577 Q295 688 183 727 L126 561 Q92 368 134 249Z";
    wash(cheek, [91, 277], [395, 359], [shadow, "#d3bb8f", paper, chalk, "#edbe79"]);
    clip(cheek, () => {
      fill("M123 212L350 133L242 551L152 627Z", reverse ? "#ffbe3d" : "#56b2a7", 0.61);
      fill("M123 227L302 179L181 366L129 373Z", chalk, 0.82);
      fill("M124 342L253 398L171 527Z", strong, 0.82);
      fill("M293 129L379 140L324 312L209 352Z", chalk, 0.73);
      knife([163, 580, 90, 335, 285, 150, 323, 87], 42, [strong, light, shadow, paper]);
      knife([151, 177, 287, 95, 384, 116, 556, 157], 36, [paper, light, strong]);
      knife([102, 473, 171, 309, 93, 296, 229, 152], 23, [deep, strong, mid]);
      knife([154, 538, 120, 487, 75, 430, 177, 314], 26, [strong, gold, paper, mid]);
      knife([177, 531, 136, 402, 167, 349, 186, 283], 17, [paper, chalk, shadow]);
      stick("M121 458 Q164 339 225 314", [mid, ink, deep], 9);
      dust(204, 400, 200, 308, [deep, chalk, gold, shadow], 2100, 1.3);
    });
    stick("M231 151 Q107 195 114 414 L159 628 Q176 702 197 725", [ink, ink, deep], 9);
    // A smaller contour interrupts the brow, opens into a nose,
    // then disappears under the slip of paper between the faces.
    fill("M348 141L471 154L548 230L383 259L337 400L290 401Z", chalk, 0.83);
    fill("M357 206L395 264L363 352L322 374Z", reverse ? hot : gold, 0.87);
    fill("M365 218L390 219L405 244L351 353Z", opposite, 0.73);
    fill("M383 260L526 155L507 265Z", light, 0.6);
    stick("M302 182 L335 172 L356 232 L307 371 Q366 393 376 357", [opposite, ink, strong], 7);
    stick("M514 160 Q439 105 396 181 L391 319", [ink, strong], 8);
    stick("M153 238 Q230 162 314 207 L354 222", [ink, soot, deep], 9);
    eye(238, 267, 1.18, deep, mid, reverse);
    eye(455, 200, 0.77, opposite, gold, !reverse);
    stick("M163 274 Q133 214 188 198 Q277 160 315 267 Q311 344 233 335 Q168 330 163 274Z",
      [strong, mid, deep], 6);
    stroke("M301 291 L466 532 L533 738", ink, 2.4);
    stick("M326 317 L194 379 L163 435", [opposite, opposite, ink], 6);
    dust(202, 318, 138, 68, [deep, carmine, ink], 220);
    // The two mouths sit outside the flower.
    fill("M110 595 Q154 581 185 606 L233 595 Q208 659 108 597", opposite);
    fill("M130 607 Q196 632 225 601 L181 638Z", strong);
    stick("M96 592 L150 608 L181 607 L201 611 L253 579", [ink, soot], 6);
    stroke("M137 625 Q182 662 228 608", ink, 1.6);
    knife([310, 102, 397, 85, 523, 119, 612, 120], 12, [ink, deep, strong]);
    knife([309, 105, 478, 133, 574, 186, 672, 143], 9, [light, mid, strong]);
    stick("M356 37 Q507 78 620 251 L819 408", [ink, deep, strong], 3);
    stroke("M97 478 C153 98 275 50 508 56 Q621 64 688 150", ink, 1.8);
    stroke("M59 361 Q34 205 194 89 L326 33", paper, 1.3);
  }

  // A single over-and-under strip, taken from the cadence of the folded
  // black-and-white cloth. The colours thin out towards its torn end.
  function hem(reverse) {
    g.save();
    g.translate(583, 292);
    g.rotate(-0.506);
    fill("M-36 -11L344 -21L299 13L42 81Z", "#9f8356", 0.33);
    fill("M-37 -30L358 -12L302 20L41 67Z", paper);
    for (let i = 0; i < 12; i++) {
      g.save();
      g.translate(i * 27, 0);
      g.scale(1, 1 - 0.052 * i);
      g.rotate(i * -0.012);
      const c = [ink, ink, reverse ? hot : blue, ink, ink, reverse ? indigo : carmine][i % 6];
      fill("M0 -27L13 -16L27 -27L15 14L0 2Z", c, 0.88);
      fill("M0 2L15 14L27 3L12 56L0 61Z", c, i % 4 ? 0.61 : 0.24);
      stroke("M6 -25L8 5L7 55", paper, 0.7);
      g.restore();
    }
    stroke("M-32 -33L371 -13L301 21L18 76", ink, 1.6);
    stroke("M23 84L299 18L342 -17", ink, 0.68);
    g.restore();
  }

  const paints = [
    ["#1d452a", "#739638", "#edeb6d", "#e9cf69"],
    ["#8b3b0c", "#e79816", "#ffdc33", "#fff396"],
    ["#781414", "#dd1922", "#ff5527", "#ff8b48"],
    ["#0d4a3b", "#00976e", "#50c293", "#cef09a"],
    ["#99350e", "#eb7913", "#ffe563", "#fff9cd"],
    ["#511026", "#ba1342", "#ef314c", "#fc8271"],
    ["#142557", "#0b46a3", "#247ac6", "#76cfdb"],
    ["#932411", "#eb4d17", "#ffa022", "#ffe555"],
    ["#214d2c", "#779331", "#c9ca3a", "#f4e499"],
    ["#0f2940", "#137579", "#17ae9a", "#a5dcc3"],
  ];
  function frond(points, i) {
    const shape = polygon(points), origin = centres[i];
    const [dark, base, light, edge] = paints[i];
    const a = points[0], b = points[1], c = points[2], d = points[3];
    const tail = points.at(-1);
    const spine = mix(origin, b, 0.46);
    const start = mix(a, tail, 0.38);
    const end = mix(c, d, 0.33);
    clip(shape, () => {
      wash(shape, a, c, [dark, base, light, base, dark]);
      wash(polygon([a, b, c, end, spine]), b, spine, [edge, light, base]);
      wash(polygon([start, spine, end, d, ...points.slice(4)]), start, d, [base, light, edge]);
      wash(polygon([a, spine, start, tail]), a, spine, [dark, base, light, edge]);
      wash(polygon([end, d, spine]), spine, d, [dark, dark, base, light]);
      for (let j = 0; j < 146; j++) {
        const u = rnd(), left = mix(a, tail, u), right = mix(c, d, u);
        const p = mix(mix(b, spine, u), mix(spine, d, u), u);
        stroke(line([left, p, right]), pick([chalk, dark, dark, edge]), between(0.29, 1.2), between(0.05, 0.45));
      }
      stroke(line([a, spine, c]), edge, 1.41);
      stroke(line([start, spine, end]), paper, 2.1);
      stroke(line([spine, d]), dark, 1.8);
      stroke(line([start, d]), dark, 0.8);
      dust(...origin, 135, 124, [edge, paper, dark, base], 830, 1.57);
      stick(line([a, b, c]), [edge, chalk, dark], 7);
      stick(line([d, tail, a]), [base, dark, ink], 6);
    });
    stroke(shape, ink, 2.33);
    stroke(line([a, b, c]), chalk, 1.48);
    const curl = mix(tail, a, 0.61);
    const fibre = new Path2D();
    fibre.moveTo(...curl);
    fibre.bezierCurveTo(...mix(tail, origin, -0.17), ...mix(a, b, -0.24), ...mix(b, a, 0.68));
    stroke(fibre, chalk, 1.35);
    stroke(line([a, mix(b, a, 0.58), mix(spine, c, 0.1)]), dark, 0.94);
  }

  fill("M0 0H1000V1000H0Z", paper);
  wash("M0 0H1000V1000H0Z", [82, 21], [872, 957], ["#e7d5af", "#fff8e4", "#efe4bf", "#f3edda"]);
  for (let i = 0; i < 6800; i++) {
    const x = rnd() * 1000, y = rnd() * 1000;
    stroke(line([[x, y], [x + between(-9, 9), y + between(-4, 4)]]),
      pick([ink, chalk, "#96785b"]), between(0.12, 0.41), rnd() * 0.32);
  }
  for (const reverse of [false, true]) {
    g.save();
    if (reverse) g.transform(-1, 0, 0, -1, 1000, 1000);
    fill("M146 70L747 26L924 243L470 563L216 717L35 231Z", reverse ? "#cc6431" : "#c2a873", 0.16);
    fill("M574 176L837 47L740 268L540 359Z", reverse ? cyan : gold, 0.48);
    fill("M900 94L715 187L786 247L928 246Z", reverse ? blue : hot, 0.83);
    fill("M842 37L862 206L661 177L698 130Z", reverse ? turquoise : straw, 0.86);
    stick("M421 160L861 33L882 206L565 198", [ink, soot], 2.6);
    knife([530, 282, 771, 225, 846, 226, 951, 138], 21, reverse ? [ink, cyan, blue] : [hot, gold, carmine]);
    portrait(reverse);
    hem(reverse);
    g.restore();
  }
  const outer = polygon([0, 1, 2, 9, 8, 7].flatMap((i) => shapes[i].slice(0, 2)));
  g.save();
  g.shadowBlur = 18 * size / 1000;
  g.shadowOffsetY = 13 * size / 1000;
  g.shadowColor = "#30140bb8";
  fill(outer, ink);
  g.restore();
  stick(outer, [ink, soot, paper], 13);
  shapes.forEach(frond);

  // Pressure in the paper grain cuts through every layer of the impression.
  const pixels = g.getImageData(0, 0, size, size);
  const p = pixels.data;
  for (let y = 0; y < size; y++) {
    const tooth = between(-3.6, 3.6);
    for (let x = 0; x < size; x++) {
      const i = 4 * (size * y + x);
      const toothDepth = 9 + Math.min(1, (240 - p[i + 1]) / 124) * 18;
      const noise = (rnd() + rnd() + rnd() - 1.5) * toothDepth + tooth;
      const wax = rnd() ** 31 * Math.min(0.56, (255 - p[i + 1]) / 280);
      for (let k = 0; k < 3; k++) p[i + k] += noise + (245 - p[i + k]) * wax;
    }
  }
  g.putImageData(pixels, 0, 0);
  g.resetTransform();
  return canvas;
}

module.exports = { printPlate };
