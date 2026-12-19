// A second interpretation of After You for two projections and one walking
// listener. The stereo field is rendered again from the path of the camera.
// Angles, cuts and the instant of each exposure are independent of GPU speed.
const { buildRoom } = require("../../components/autopoiesis/architecture");
const { performance, finishBeat } = require("../../lib/autopoiesis/pair");
const { makeEdition } = require("../../lib/autopoiesis/paper");
const { beatFrames } = require("../../lib/autopoiesis/theatre");
const { unpack, wav } = require("../../lib/autopoiesis/reels");
const { beats, tempo } = require("../../lib/autopoiesis/afterYou");

const fps = 30;
const frames = Math.round(tempo * fps);
const stops = [
  [0, 0], [3.6, 0], [10.2, 0.84], [12, 0.87], [18, 0.27], [24, -0.99],
  [25.8, -0.99], [30, -0.12], [34.2, 0.36], [40.2, 0.05], [42, 0],
  [45, -0.33], [48, 0.48], [51, -0.03], [57.6, 0.98], [63, 0.24],
  [67.8, 0], [72, 0],
];

function glide(t, a, b) {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

function walk(time) {
  const i = stops.findIndex(([t]) => t > time);
  if (i < 1) return 0;
  const [a, x] = stops[i - 1], [b, y] = stops[i];
  return x + (y - x) * glide(time, a, b);
}

function framing(t) {
  if (t < 3) return { side: 0, zoom: 2.59 - 0.31 * glide(t, 0, 3), x: -0.25, y: 0.33 };
  if (t < 6) return { side: 1, zoom: 2.28 - 1.1 * glide(t, 3, 7), x: 0.24, y: -0.19 };
  if (t < 12) return { side: 0, zoom: 1.11, x: -0.28 };
  if (t < 18) return { side: 1, zoom: 1.78 - 0.61 * glide(t, 12, 18), x: -0.39 };
  if (t < 24) return { side: 0, zoom: 1.15, x: 0.11, y: -0.2 };
  if (t < 30) return { side: 1, zoom: 1.29, y: -1.21 + glide(t, 25.2, 30) * 1.21, x: 0.3 };
  if (t < 42) return { side: 2, zoom: 1.08 + 0.28 * glide(t, 30, 39) };
  if (t < 51) {
    const n = Math.floor((t - 42) / 1.5);
    return { side: n % 2, zoom: 2.09 + 0.17 * n, y: n % 2 ? -0.15 : 0.15 };
  }
  if (t < 57) return { side: 1, zoom: 1.05, x: -0.2 };
  if (t < 63) return { side: 0, zoom: 1.31, x: -0.28, y: 0.24 };
  if (t < 69) return { side: 2, zoom: 1.1 + 0.25 * glide(t, 63, 69) };
  return { side: 1, zoom: 2.59, x: 0.25, y: -0.33 };
}

function canvas(width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function encode(bytes) {
  let chunks = "";
  for (let i = 0; i < bytes.length; i += 16384) {
    chunks += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return btoa(chunks);
}

async function prepare({ plate, reels, width, height }) {
  const picture = new Image();
  picture.src = "data:image/webp;base64," + plate;
  await picture.decode();
  const n = picture.naturalWidth;
  const table = canvas(n, n).getContext("2d");
  table.drawImage(picture, 0, 0);
  const original = table.getImageData(0, 0, n, n);
  const voices = Object.entries(reels).flatMap(([name, base64]) =>
    unpack(Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)), name));

  function reset() {
    const edition = makeEdition(original);
    for (const cut of [0, 2, 4, 5, 9]) edition.pass(cut);
    return { sheets: edition.sheets, play: performance(voices) };
  }

  function soundtrack() {
    const { sheets, play } = reset();
    const file = wav(beats * beatFrames), data = new DataView(file.buffer);
    let offset = 44;
    for (let b = 0; b < beats; b++) {
      const chunk = play(b, sheets, 0, walk(b * tempo), true);
      finishBeat(chunk);
      for (let j = 0; j < beatFrames; j++) {
        for (const channel of chunk.audio) {
          data.setInt16(offset, Math.round(channel[j] * 32767), true);
          offset += 2;
        }
      }
    }
    return encode(file);
  }

  const { sheets, play } = reset();
  const actors = sheets.map((sheet) => {
    const stage = canvas(n, n);
    const surface = canvas(1, 1);
    return { stage, surface, sheet, room: buildRoom(surface, n), version: -1 };
  });
  const screen = canvas(width, height).getContext("2d", { alpha: false });
  let lastBeat = -1, chunk = null, previousB = null;

  // B answers nine frames later. Keep its previous motion going across the
  // cut between two WAVE buffers, just as the player keeps its trailing sound.
  function expose(frame) {
    const t = frame / fps, beat = Math.floor(frame / frames);
    while (lastBeat < beat) {
      if (chunk) {
        finishBeat(chunk);
        previousB = chunk.ink[0].mark;
      }
      lastBeat++;
      chunk = play(lastBeat, sheets, 0, walk(lastBeat * tempo), true);
    }
    const lens = framing(t);
    const w = lens.side === 2 ? width / 2 : width;
    for (const [side, actor] of actors.entries()) {
      if (lens.side !== 2 && lens.side !== side) continue;
      const { stage, surface, sheet, room } = actor;
      if (surface.width !== w) room.size(w, height);
      if (actor.version !== sheet.version) {
        stage.getContext("2d").putImageData(new ImageData(sheet.image.data, n, n), 0, 0);
        actor.version = sheet.version;
      }
      const at = frame % frames - side * frames / 2;
      const mark = at < 0 ? previousB : chunk.ink[1 - side].mark;
      const dt = (at + frames) % frames / fps;
      const swing = mark && dt < 0.54 ? Math.sin(Math.PI * dt / 0.54) ** 2 : 0;
      room.expose({ stage, sheet, mark, position: walk(t) }, swing, lens);
      screen.drawImage(surface, lens.side === 2 ? side * w : 0, 0);
    }
    return screen.canvas;
  }

  window.projection = {
    soundtrack,
    frames: frames * beats,
    fps,
    frame: (i) => expose(i).toDataURL("image/jpeg", 0.962).split(",")[1],
    proof() {
      const cuts = [0, 2.7, 3.1, 5.73, 7.03, 11, 13.25, 17, 20.2, 23.5, 24.7, 28, 30, 34.2,
        39, 43, 45.6, 49.7, 51.2, 58.7, 62, 65.2, 68.7, 71.5];
      const proof = canvas(1600, 1350).getContext("2d");
      cuts.forEach((t, i) => proof.drawImage(expose(Math.round(t * fps)), (i % 4) * 400,
        Math.floor(i / 4) * 225, 400, 225));
      return proof.canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    },
  };
}

window.prepare = prepare;
