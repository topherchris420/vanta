// Original studio text. Keep hard line boundaries: each start is the clue.
const LISTENING_LINES = Object.freeze([
  "Let the room settle before you touch the dial.",
  "If you hear the street, leave it in the piece.",
  "Sand makes a map of the places it can rest.",
  "Try one note, then another, without hurrying.",
  "Even the still lines belong to the sound.",
  "Notice what changes when you stop.",
]);

const LISTENING_INITIALS = Object.freeze(LISTENING_LINES.map((line) => line[0]));

module.exports = { LISTENING_LINES, LISTENING_INITIALS };
