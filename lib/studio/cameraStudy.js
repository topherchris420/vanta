// An optional lens study in a photograph's PNG metadata. It records only
// camera controls, never orientation, location, time, audio or visitor data.
const { FOCAL_LENGTHS, F_STOPS, NEAR_FOCUS, FAR_FOCUS } = require('./lens');
const { crc32, withPngText } = require('./chordEdition');

const KEYWORD = 'Vanta Camera Study';
const FORMAT = 'vanta.camera-study';
const VERSION = 1;
const MAX_PNG_BYTES = 64 * 1024 * 1024;
const MAX_RECORD = 1024;
const signature = [137, 80, 78, 71, 13, 10, 26, 10];
const tag = (bytes) => String.fromCharCode(...bytes);
const validNumber = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

function parseStudy(record) {
  if (!record || record.format !== FORMAT || record.version !== VERSION) {
    throw new Error('This photograph does not have a supported camera study.');
  }
  const { focalLength, fStop, focus, exposure } = record;
  if (!FOCAL_LENGTHS.includes(focalLength) || !F_STOPS.includes(fStop)
    || !validNumber(focus, NEAR_FOCUS, FAR_FOCUS) || !validNumber(exposure, -3, 3)) {
    throw new Error('The camera study contains invalid settings.');
  }
  // Return exactly the known fields, not arbitrary contents from the file.
  return { format: FORMAT, version: VERSION, focalLength, fStop, focus, exposure };
}

function createStudy(camera, exposure, ultra) {
  return parseStudy({ format: FORMAT, version: VERSION, focalLength: camera.focalLength,
    fStop: ultra ? camera.fStop : 0, focus: camera.focus, exposure });
}

function readStudy(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_PNG_BYTES || bytes.length < 45
    || !signature.every((byte, i) => bytes[i] === byte)) {
    throw new Error('Choose a PNG photograph under 64 MB.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let study = null;
  let ended = false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    const type = tag(bytes.subarray(at + 4, at + 8));
    const end = at + 12 + size;
    if (end > bytes.length || (at === 8 && (type !== 'IHDR' || size !== 13))) throw new Error('The photograph is damaged.');
    if (type === 'tEXt' && size >= KEYWORD.length + 1
      && tag(bytes.subarray(at + 8, at + 8 + KEYWORD.length)) === KEYWORD
      && bytes[at + 8 + KEYWORD.length] === 0) {
      if (study || size > MAX_RECORD || view.getUint32(end - 4) !== crc32(bytes.subarray(at + 4, end - 4))) {
        throw new Error('The camera study is damaged or ambiguous.');
      }
      let record;
      try { record = JSON.parse(tag(bytes.subarray(at + 9 + KEYWORD.length, end - 4))); }
      catch { throw new Error('The camera study is not readable.'); }
      study = parseStudy(record);
    }
    if (type === 'IEND') {
      if (size !== 0 || end !== bytes.length) throw new Error('The photograph is damaged.');
      ended = true;
      break;
    }
    at = end;
  }
  if (!ended) throw new Error('The photograph is damaged.');
  if (!study) throw new Error('This photograph has no camera study. Your settings have not changed.');
  return study;
}

function stampStudy(bytes, study) {
  return withPngText(bytes, KEYWORD, JSON.stringify(parseStudy(study)));
}

function canApplyStudy(study, ultra) {
  return ultra || study.fStop === 0;
}

module.exports = { KEYWORD, FORMAT, VERSION, MAX_PNG_BYTES, createStudy, parseStudy, stampStudy, readStudy, canApplyStudy };
