// The Chord Press's editions. A print is a chord, so an edition carries both:
// the sheet, the sound of the chord as the studio strums it, and a small
// record that can reopen the press at the same chord. Everything is made and
// read in the browser. Nothing is uploaded, timed, or tied to the visitor:
// the same chord always makes byte-identical files.

const { createStrum } = require("../signalExperience");

const FORMAT = "vanta.chord-press.edition";
const VERSION = 1;
const SAMPLE_RATE = 44100;
// Web Audio stops the oscillators 50 ms after the ring ends; a short tail of
// silence after that lets a player finish without a click.
const STOP_SECONDS = 0.05;
const TAIL_SECONDS = 0.25;
const KEYWORD = "Vanta Edition";
const MAX_RECORD_BYTES = 64 * 1024;
const TAU = Math.PI * 2;

const voicesOf = (channels, ids) =>
  channels.filter((channel) => ids.includes(channel.id)).sort((a, b) => a.frequency - b.frequency);

// One bit per channel in their listed order, printed in the margin as V–1F.
function editionCode(channels, ids) {
  const mask = channels.reduce((sum, channel, i) => sum + (ids.includes(channel.id) ? 2 ** i : 0), 0);
  return mask.toString(16).toUpperCase().padStart(2, "0");
}

function strumLength(voicing, sampleRate = SAMPLE_RATE) {
  return Math.ceil((voicing.attack + voicing.hold + voicing.ring + STOP_SECONDS + TAIL_SECONDS) * sampleRate);
}

// The strum from hooks/useStudioAudio.js, sample for sample: sines entering a
// roll apart, a linear attack to the capped level, a held breath, then an
// exponential ring to 0.0001. Mono and dry: the room's panner places a sound
// for a listener standing in it, which a file cannot know.
function strumSamples(frequencies, sampleRate = SAMPLE_RATE) {
  const voicing = createStrum(frequencies);
  const peak = voicing.attack;
  const held = peak + voicing.hold;
  const end = held + voicing.ring;
  const stop = end + STOP_SECONDS;
  const samples = new Float32Array(strumLength(voicing, sampleRate));
  if (!voicing.voices.length) return samples;
  const floor = 0.0001 / voicing.level;
  const last = Math.min(samples.length, Math.ceil(stop * sampleRate));
  for (let i = 0; i < last; i++) {
    const t = i / sampleRate;
    const gain = t < peak ? voicing.level * (t / peak)
      : t < held ? voicing.level
        : t < end ? voicing.level * floor ** ((t - held) / (end - held))
          : 0.0001;
    let sum = 0;
    for (const voice of voicing.voices) {
      if (t >= voice.delay) sum += voice.gain * Math.sin(TAU * voice.frequency * (t - voice.delay));
    }
    samples[i] = gain * sum;
  }
  return samples;
}

function asciiJson(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

function createEdition(channels, ids) {
  const voices = voicesOf(channels, ids);
  if (!voices.length) throw new RangeError("An edition needs at least one note.");
  const voicing = createStrum(voices.map((voice) => voice.frequency));
  const code = editionCode(channels, ids);
  return {
    format: FORMAT,
    version: VERSION,
    edition: "V–" + code,
    title: "Study for " + ["silence", "one voice", "two voices", "three voices", "four voices", "five voices"][voices.length],
    press: "The Chord Press, Vanta Studio",
    artist: "Christopher Woodyard",
    channels: voices.map((voice) => voice.id),
    notes: voices.map((voice) => voice.note),
    frequencies: voices.map((voice) => voice.frequency),
    strum: {
      sampleRate: SAMPLE_RATE,
      level: voicing.level,
      attack: voicing.attack,
      hold: voicing.hold,
      ring: voicing.ring,
      roll: voices.length > 1 ? voicing.voices[1].delay : 0,
    },
    files: {
      print: "Vanta-Chord-Press-" + code + ".png",
      sound: "Vanta-Chord-Press-" + code + ".wav",
      record: "Vanta-Chord-Press-" + code + ".edition.json",
    },
  };
}

function serializeEdition(edition) {
  return JSON.stringify(edition, null, 2) + "\n";
}

/* ------------------------------------------------------------------ WAV */

function writeTag(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

// 16-bit mono PCM. An optional LIST/INFO chunk names the print and carries
// the edition record in its comment, so the sound can reopen the press too.
function encodeWav(samples, { sampleRate = SAMPLE_RATE, info = {} } = {}) {
  const fields = Object.entries(info).map(([id, text]) => {
    const body = String(text) + "\0";
    return { id, body, size: body.length + (body.length % 2) };
  });
  const listSize = fields.length ? 4 + fields.reduce((sum, field) => sum + 8 + field.size, 0) : 0;
  const dataSize = samples.length * 2;
  const bytes = new Uint8Array(12 + 24 + (listSize ? 8 + listSize : 0) + 8 + dataSize);
  const view = new DataView(bytes.buffer);
  writeTag(view, 0, "RIFF"); view.setUint32(4, bytes.length - 8, true); writeTag(view, 8, "WAVE");
  writeTag(view, 12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  let at = 36;
  if (listSize) {
    writeTag(view, at, "LIST"); view.setUint32(at + 4, listSize, true); writeTag(view, at + 8, "INFO");
    at += 12;
    for (const field of fields) {
      writeTag(view, at, field.id); view.setUint32(at + 4, field.size, true);
      writeTag(view, at + 8, field.body);
      at += 8 + field.size;
    }
  }
  writeTag(view, at, "data"); view.setUint32(at + 4, dataSize, true);
  at += 8;
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(at + i * 2, Math.round(32767 * Math.max(-1, Math.min(1, samples[i]))), true);
  }
  return bytes;
}

function chordWav(channels, ids) {
  const edition = createEdition(channels, ids);
  return encodeWav(strumSamples(edition.frequencies), {
    info: {
      INAM: edition.title + ", " + edition.edition,
      IART: edition.artist,
      IPRD: edition.press,
      ICMT: asciiJson(edition),
    },
  });
}

const readTag = (bytes, offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
const latin1 = (bytes) => {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
};

function wavRecord(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    if (readTag(bytes, at) === "LIST" && readTag(bytes, at + 8) === "INFO") {
      for (let field = at + 12; field + 8 <= Math.min(at + 8 + size, bytes.length);) {
        const fieldSize = view.getUint32(field + 4, true);
        if (readTag(bytes, field) === "ICMT") {
          return latin1(bytes.subarray(field + 8, field + 8 + fieldSize)).replace(/\0+$/, "");
        }
        field += 8 + fieldSize + (fieldSize % 2);
      }
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/* ------------------------------------------------------------------ PNG */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const isPng = (bytes) => PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
const isWav = (bytes) => bytes.length >= 12 && readTag(bytes, 0) === "RIFF" && readTag(bytes, 8) === "WAVE";

// A tEXt chunk right after IHDR, so the record travels with the picture.
function withPngText(png, keyword, text) {
  if (!isPng(png)) throw new TypeError("Not a PNG.");
  const ihdrEnd = 8 + 8 + new DataView(png.buffer, png.byteOffset).getUint32(8) + 4;
  const body = new Uint8Array(4 + keyword.length + 1 + text.length);
  writeTag(new DataView(body.buffer), 0, "tEXt" + keyword + "\0" + text);
  const chunk = new Uint8Array(12 + body.length - 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.length - 4);
  chunk.set(body, 4);
  view.setUint32(chunk.length - 4, crc32(body));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, ihdrEnd));
  out.set(chunk, ihdrEnd);
  out.set(png.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return out;
}

function pngRecord(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    const type = readTag(bytes, at + 4);
    if (type === "tEXt") {
      const text = latin1(bytes.subarray(at + 8, at + 8 + size));
      const split = text.indexOf("\0");
      if (text.slice(0, split) === KEYWORD) return text.slice(split + 1);
    }
    if (type === "IEND") break;
    at += 12 + size;
  }
  return null;
}

function stampPrint(png, channels, ids) {
  return withPngText(png, KEYWORD, asciiJson(createEdition(channels, ids)));
}

/* ------------------------------------------------------------- reopening */

// Reads an edition back from its record, its print or its sound. Returns the
// chord to press; throws an Error whose message can be shown to the visitor.
function readEdition(bytes, channels) {
  let text;
  if (isPng(bytes)) text = pngRecord(bytes);
  else if (isWav(bytes)) text = wavRecord(bytes);
  else if (bytes.length <= MAX_RECORD_BYTES) text = new TextDecoder().decode(bytes);
  if (text == null) throw new Error("This file does not carry a Chord Press edition.");
  let record;
  try {
    record = JSON.parse(text);
  } catch {
    throw new Error("This file does not carry a Chord Press edition.");
  }
  return parseEdition(record, channels);
}

function parseEdition(record, channels) {
  if (!record || record.format !== FORMAT) throw new Error("This file does not carry a Chord Press edition.");
  if (!Number.isInteger(record.version) || record.version > VERSION) {
    throw new Error("This edition was made by a newer press.");
  }
  const known = new Map(channels.map((channel) => [channel.id, channel]));
  const ids = Array.isArray(record.channels) ? [...new Set(record.channels)] : [];
  if (!ids.length || ids.length !== record.channels.length || !ids.every((id) => known.has(id))) {
    throw new Error("This edition names notes the press does not have.");
  }
  const voices = voicesOf(channels, ids);
  const retuned = !Array.isArray(record.frequencies)
    || record.frequencies.length !== voices.length
    || voices.some((voice, i) => voice.frequency !== record.frequencies[i]);
  return { ids: voices.map((voice) => voice.id), edition: "V–" + editionCode(channels, ids), notes: voices.map((voice) => voice.note), retuned };
}

// What the sound file holds, for anyone who would rather read it.
function describeSound(channels, ids) {
  const edition = createEdition(channels, ids);
  const seconds = strumLength(createStrum(edition.frequencies)) / SAMPLE_RATE;
  const notes = edition.notes.map((note, i) => `${note} (${edition.frequencies[i]} Hz)`).join(", ");
  const how = edition.notes.length > 1 ? "rolled up from the lowest note" : "struck once";
  return `${notes}, ${how}, held for half a second, then left to ring. ${seconds.toFixed(1)} seconds, mono.`;
}

module.exports = {
  FORMAT,
  VERSION,
  SAMPLE_RATE,
  KEYWORD,
  editionCode,
  strumSamples,
  createEdition,
  serializeEdition,
  encodeWav,
  chordWav,
  wavRecord,
  crc32,
  withPngText,
  pngRecord,
  stampPrint,
  readEdition,
  parseEdition,
  describeSound,
};
