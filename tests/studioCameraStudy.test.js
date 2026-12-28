const test = require('node:test');
const assert = require('node:assert/strict');
const { crc32, withPngText } = require('../lib/studio/chordEdition');
const s = require('../lib/studio/cameraStudy');

// A real 1x1 PNG, including compressed image pixels. No visitor file is used.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2uoAAAAASUVORK5CYII=', 'base64');
const camera = { focalLength: 85, fStop: 1.4, focus: 3.725 };
const record = s.createStudy(camera, -1.2, true);

const encode = (x) => withPngText(png, s.KEYWORD, JSON.stringify(x));

test('camera controls exactly round-trip without changing any original PNG bytes', () => {
  const stamped = s.stampStudy(png, record);
  assert.deepEqual(s.readStudy(stamped), record);
  const extra = stamped.length - png.length;
  assert.deepEqual(Buffer.from(stamped.subarray(0, 33)), png.subarray(0, 33));
  assert.deepEqual(Buffer.from(stamped.subarray(33 + extra)), png.subarray(33));
  const view = new DataView(stamped.buffer, stamped.byteOffset, stamped.byteLength);
  assert.equal(view.getUint32(33 + extra - 4), crc32(stamped.subarray(37, 33 + extra - 4)));
  assert.deepEqual(Object.keys(record), ['format', 'version', 'focalLength', 'fStop', 'focus', 'exposure']);
});

test('normal camera does not record an unavailable aperture; open aperture needs Ultra', () => {
  const standard = s.createStudy(camera, 0, false);
  assert.equal(standard.fStop, 0);
  assert.equal(s.canApplyStudy(standard, false), true);
  assert.equal(s.canApplyStudy(record, false), false);
  assert.equal(s.canApplyStudy(record, true), true);
});

test('unrelated, stripped, corrupt and duplicate metadata are refused', () => {
  assert.throws(() => s.readStudy(png), /no camera study/);
  assert.throws(() => s.readStudy(withPngText(png, 'Vanta Edition', '{}')), /no camera study/);
  const stamped = s.stampStudy(png, record);
  const damaged = Uint8Array.from(stamped);
  damaged[33 + 8 + s.KEYWORD.length + 2] ^= 1;
  assert.throws(() => s.readStudy(damaged), /damaged/);
  assert.throws(() => s.readStudy(stamped.subarray(0, stamped.length - 2)), /damaged/);
  assert.throws(() => s.readStudy(s.stampStudy(stamped, record)), /ambiguous/);
  assert.throws(() => s.readStudy(Uint8Array.of(0, 1, 2)), /Choose a PNG/);
  assert.throws(() => s.readStudy(withPngText(png, s.KEYWORD, 'x'.repeat(1024))), /ambiguous/);
});

test('version and numeric constraints are strict; extra fields never escape into controls', () => {
  for (const mutation of [{ version: 2 }, { version: 0 }, { format: 'other' }, { focalLength: 123 }, { focus: -1 }, { focus: 41 }, { focus: '3' }, { fStop: 0.5 }, { exposure: 3.01 }, { exposure: null }]) {
    assert.throws(() => s.readStudy(encode({ ...record, ...mutation })), /settings|supported/);
  }
  assert.deepEqual(s.readStudy(encode({ ...record, pose: { x: 5 }, visitor: 'not copied' })), record);
  assert.throws(() => s.parseStudy({ ...record, focus: Infinity }), /invalid/);
  assert.throws(() => s.readStudy(withPngText(png, s.KEYWORD, 'not json')), /not readable/);
});
