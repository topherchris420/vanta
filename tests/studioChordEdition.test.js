const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const practice = require("../data/practice");
const { createStrum } = require("../lib/signalExperience");
const edition = require("../lib/studio/chordEdition");

const { channels } = practice;
const ALL = channels.map((channel) => channel.id);
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const sorted = (ids) => channels.filter((c) => ids.includes(c.id)).sort((a, b) => a.frequency - b.frequency);

// Amplitude of one frequency in a window, by correlation.
function amplitudeAt(samples, rate, hz, from, to) {
  let re = 0;
  let im = 0;
  for (let i = from; i < to; i++) {
    re += samples[i] * Math.cos((2 * Math.PI * hz * i) / rate);
    im += samples[i] * Math.sin((2 * Math.PI * hz * i) / rate);
  }
  return (2 * Math.hypot(re, im)) / (to - from);
}

function wavParts(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const chunks = {};
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    chunks[tag(at)] = { at: at + 8, size };
    at += 8 + size + (size % 2);
  }
  return { view, tag, chunks };
}

test("the WAV is the studio's strum: same voicing, envelope and length", () => {
  const ids = ["music", "writing"];
  const freqs = sorted(ids).map((c) => c.frequency);
  const voicing = createStrum(freqs);
  const samples = edition.strumSamples(freqs, 44100);
  const end = voicing.attack + voicing.hold + voicing.ring;
  assert.equal(samples.length, Math.ceil((end + 0.05 + 0.25) * 44100));

  // Before the roll reaches the second string, only the lowest note sounds.
  const roll = voicing.voices[1].delay;
  assert.ok(roll > 0);
  const early = Math.floor(roll * 44100);
  assert.ok(amplitudeAt(samples, 44100, freqs[0], 0, early) > 0.001);
  assert.ok(amplitudeAt(samples, 44100, freqs[1], 0, early) < amplitudeAt(samples, 44100, freqs[0], 0, early) / 3);

  // Held at the capped level, each voice at an equal share of it.
  const from = Math.ceil((voicing.attack + 0.05) * 44100);
  const to = Math.floor((voicing.attack + voicing.hold) * 44100);
  freqs.forEach((hz) => {
    const level = amplitudeAt(samples, 44100, hz, from, to);
    assert.ok(Math.abs(level - voicing.level / freqs.length) < 0.004, `${hz} Hz held at ${level}`);
  });
  const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  assert.ok(peak <= voicing.level + 1e-9 && peak > voicing.level * 0.8);

  // Rung down to the same floor, then silence after the oscillators stop.
  const tail = Math.ceil((end + 0.051) * 44100);
  assert.ok(samples.subarray(tail).every((value) => value === 0));
  assert.ok(Math.abs(samples[Math.floor(end * 44100) - 1]) <= 0.0002);
});

test("a single note uses the single-note level", () => {
  const samples = edition.strumSamples([196], 44100);
  const voicing = createStrum([196]);
  const held = amplitudeAt(samples, 44100, 196, Math.ceil(0.1 * 44100), Math.floor(0.55 * 44100));
  assert.ok(Math.abs(held - voicing.level) < 0.003);
});

test("the WAV is 16-bit mono PCM and carries the edition", () => {
  const bytes = edition.chordWav(channels, ALL);
  const { view, tag, chunks } = wavParts(bytes);
  assert.equal(tag(0), "RIFF");
  assert.equal(view.getUint32(4, true), bytes.length - 8);
  assert.equal(tag(8), "WAVE");
  assert.equal(view.getUint16(chunks["fmt "].at, true), 1);
  assert.equal(view.getUint16(chunks["fmt "].at + 2, true), 1);
  assert.equal(view.getUint32(chunks["fmt "].at + 4, true), edition.SAMPLE_RATE);
  assert.equal(view.getUint16(chunks["fmt "].at + 14, true), 16);
  const frames = edition.strumSamples(sorted(ALL).map((c) => c.frequency)).length;
  assert.equal(chunks.data.size, frames * 2);
  assert.equal(chunks.data.at + chunks.data.size, bytes.length);
  assert.ok(chunks.LIST);

  const opened = edition.readEdition(bytes, channels);
  assert.deepEqual(opened.ids, sorted(ALL).map((c) => c.id));
  assert.equal(opened.edition, "V–1F");
  assert.equal(opened.retuned, false);
});

test("the same chord always makes the same files, with nothing about the visitor", () => {
  const ids = ["art", "music", "worlds"];
  assert.deepEqual(edition.chordWav(channels, ids), edition.chordWav(channels, [...ids].reverse()));
  const record = edition.createEdition(channels, ids);
  assert.deepEqual(Object.keys(record).sort(), [
    "artist", "channels", "edition", "files", "format", "frequencies", "notes", "press", "strum", "title", "version",
  ]);
  assert.doesNotMatch(edition.serializeEdition(record), /date|time|agent|location|user/i);
  assert.equal(record.title, "Study for three voices");
  assert.deepEqual(record.notes, sorted(ids).map((c) => c.note));
  assert.equal(record.files.print, `Vanta-Chord-Press-${edition.editionCode(channels, ids)}.png`);
});

test("the edition record reopens the press at its chord", () => {
  const ids = ["instruments", "writing"];
  const text = edition.serializeEdition(edition.createEdition(channels, ids));
  const opened = edition.readEdition(new TextEncoder().encode(text), channels);
  assert.deepEqual(opened.ids, sorted(ids).map((c) => c.id));
  assert.deepEqual(opened.notes, sorted(ids).map((c) => c.note));

  const retuned = channels.map((c) => (c.id === "writing" ? { ...c, frequency: c.frequency * 2 } : c));
  assert.equal(edition.readEdition(new TextEncoder().encode(text), retuned).retuned, true);
});

test("foreign, damaged or newer files are refused with a readable reason", () => {
  const bytes = (value) => new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value));
  const good = edition.createEdition(channels, ["music"]);
  assert.throws(() => edition.readEdition(bytes("not json"), channels), /does not carry/);
  assert.throws(() => edition.readEdition(bytes({ ...good, format: "other" }), channels), /does not carry/);
  assert.throws(() => edition.readEdition(bytes({ ...good, version: 99 }), channels), /newer press/);
  assert.throws(() => edition.readEdition(bytes({ ...good, channels: ["ghost"] }), channels), /does not have/);
  assert.throws(() => edition.readEdition(bytes({ ...good, channels: [] }), channels), /does not have/);
  assert.throws(() => edition.readEdition(bytes({ ...good, channels: ["music", "music"] }), channels), /does not have/);
  assert.throws(() => edition.readEdition(new Uint8Array(200 * 1024).fill(32), channels), /does not carry/);
  assert.throws(() => edition.readEdition(edition.encodeWav(new Float32Array(10)), channels), /does not carry/);
  assert.throws(() => edition.createEdition(channels, []), /at least one note/);
});

test("the print's PNG gains a valid tEXt chunk after IHDR and reopens the press", () => {
  const chunk = (type, data) => {
    const body = new Uint8Array(4 + data.length);
    body.set([...type].map((c) => c.charCodeAt(0)));
    body.set(data, 4);
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(body, 4);
    view.setUint32(8 + data.length, edition.crc32(body));
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array([1, 2, 3])), chunk("IEND", new Uint8Array())];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (png.set(p, at), at + p.length), 0);

  assert.equal(edition.crc32(new TextEncoder().encode("IEND")), 0xae426082);
  const stamped = edition.stampPrint(png, channels, ["art", "worlds"]);
  const view = new DataView(stamped.buffer);
  const types = [];
  for (let at = 8; at < stamped.length;) {
    const size = view.getUint32(at);
    const type = String.fromCharCode(...stamped.subarray(at + 4, at + 8));
    types.push(type);
    assert.equal(view.getUint32(at + 8 + size), edition.crc32(stamped.subarray(at + 4, at + 8 + size)), `${type} CRC`);
    at += 12 + size;
  }
  assert.deepEqual(types, ["IHDR", "tEXt", "IDAT", "IEND"]);
  const textSize = view.getUint32(8 + 25);
  assert.ok(stamped.subarray(8 + 25 + 8, 8 + 25 + 8 + textSize).every((byte) => byte > 0 && byte < 0x80 || byte === 0), "record is plain ASCII");
  assert.equal(stamped.subarray(8 + 25 + 8, 8 + 25 + 8 + textSize).filter((byte) => byte === 0).length, 1, "one keyword separator");
  assert.deepEqual(edition.readEdition(stamped, channels).ids, sorted(["art", "worlds"]).map((c) => c.id));
  assert.throws(() => edition.readEdition(png, channels), /does not carry/);
});

test("the export stays true to the studio strum and keeps its contracts", () => {
  const hook = read("hooks/useStudioAudio.js");
  // If the studio's strum changes shape, the file must change with it.
  assert.match(hook, /const voicing = createStrum\(frequencies\)/);
  assert.match(hook, /linearRampToValueAtTime\(voicing\.level, peak\)/);
  assert.match(hook, /exponentialRampToValueAtTime\(0\.0001, end\)/);
  assert.match(hook, /oscillator\.start\(now \+ voice\.delay\)/);
  assert.match(hook, /oscillator\.stop\(end \+ 0\.05\)/);
  assert.match(hook, /oscillator\.type = "sine"/);

  // Exporting and reopening are silent and local.
  for (const file of ["lib/studio/chordEdition.js", "lib/studio/chordPrint.js"]) {
    const source = read(file);
    assert.doesNotMatch(source, /AudioContext|fetch\(|XMLHttpRequest|sendBeacon|localStorage|\.play\(/, file);
  }
  const panel = read("components/studio/panels/Places.js");
  ["Save print (PNG)", "Save sound (WAV)", "Save edition", "Reopen an edition"].forEach((label) =>
    assert.ok(panel.includes(`>${label}</button>`), label)
  );
  assert.match(panel, /role="status" aria-live="polite"/);
  assert.match(panel, /accept="\.json,\.png,\.wav/);
  assert.match(read("pages/studio.js"), /reopenEdition: \(ids\) => pullPrint\(ids\)/);
});

test("the text description says what the sound file holds", () => {
  const text = edition.describeSound(channels, ["music"]);
  assert.match(text, /^G3 \(196 Hz\), struck once, held for half a second, then left to ring\. 2\.\d seconds, mono\.$/);
  assert.match(edition.describeSound(channels, ALL), /rolled up from the lowest note/);
});
