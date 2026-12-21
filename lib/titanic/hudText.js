// The words the crossing puts on screen, and the numbers it prints, as
// games/folio/game/hud.gd draws them (title, brief, playing, letter, music,
// home and lost). Pure, so the page (components/titanic/RunHud.js and
// Lab.js) and the node checks read the same lines. Runs of spaces are
// hud.gd's own gaps; the page keeps them (white-space: pre).

const TEXT = {
  title: {
    brand: "VERS3DYNAMICS    /    FIELD RECORDINGS",
    when: "NORTH ATLANTIC    /    15 APR 1912",
    name: ["A Name", "in October"],
    lede: ["Carry a letter to Titanic’s violinist", "before the band begins its last hymn."],
    begin: "CROSS TO 1912",
    passage: "Passage     /     ",
    passages: { clock: "Against the clock    ·    112 s", lastCall: "Last call    ·    49 s", free: "Untimed   ·   optional guide" },
    best: "BEST CROSSING    /    %.1f s",
    warning: "Fiction inspired by real people   ·   Contains sounds of distress",
    log: "Ship survey, history & controls",
  },
  // The logbook (logbook()): what is known, the sources, and the controls.
  // The controls keep the keyboard column; Pause and Mute / captions are
  // left out (P and Esc release the mouse here, captions are always on).
  log: {
    brand: "LOGBOOK    /    01",
    title: "What we know",
    paragraphs: [
      ["John Law Hume was twenty-one, a violinist from", "Dumfries. His fiancée, Mary Costin, was expecting", "a child. The letter draws on their family’s record."],
      ["Survivors remembered music. Accounts differ on", "the last tune and where the players stood. This", "story uses Lowell Mason’s melody, Bethany."],
      ["The time link, the encounter and the hazards are", "imagined. The route follows the port Boat Deck.", "The last minutes are compressed for play."],
    ],
    sources: ["Sources    /    National Records of Scotland  ·  British inquiry, 1912", "Strings    /    VSCO 2 Community Edition  ·  S. Gossner  ·  CC0"],
    back: "BACK",
    survey: "Explore the ship",
    heading: "THE CROSSING",
    controls: [
      ["Walk", "W A S D"],
      ["Look", "Mouse  /  arrows"],
      ["Interact", "E  /  click"],
      ["Sprint", "Shift"],
      ["Brace", "Space"],
      ["Find signal", "Q"],
    ],
    notes: [
      "Hold Brace through a shudder or to steady yourself",
      "against falling luggage. Use Signal to find the way.",
      "On touch screens drag left to walk and right to turn.",
      "In Untimed, hold Q, Y or Find to follow the signal.",
    ],
  },
  brief: {
    ship: "R.M.S.   TITANIC",
    where: "PORT    /    02:03 AM",
    signal: "VERS3DYNAMICS    /    SIGNAL 1912",
    day: "15 April",
    sea: "North Atlantic Ocean",
    link: "TEMPORAL LINK",
    wireless: "WIRELESS   /   ",
    calls: ["C Q D", "    D E", "    M G Y"],
    skip: "Skip   /   ",
    skipWith: { keys: "Enter", touch: "Tap" },
  },
  playing: {
    port: "PORT    /    ",
    zones: ["2ND CLASS", "AMIDSHIPS", "1ST CLASS"],
    cut: "    /    LINE CUT",
    headings: { clock: "BEFORE THE HYMN", lastCall: "LAST CALL", free: "OPEN PASSAGE" },
    untimed: "Untimed",
    aft: "AFT",
    bow: "BOW",
    turn: "Turn",
    latch: ["LATCH    /    ", " OF 2"],
    catchWith: { keys: "Press E", touch: "Tap" },
    gold: " in the gold band",
    hold: "HOLD",
    holdUse: "Hold Use   /   ",
    brace: { keys: "HOLD SPACE", touch: "BRACE", cue: "    /    BRACE FOR IMPACT", held: "BRACED" },
    groan: "[ Steel groans below deck ]",
    look: "Click to look    /    or use the arrow keys",
    keys: [
      ["WASD", "Move"],
      ["Shift", "Sprint"],
      ["Space", "Brace"],
      ["Q", "Signal"],
    ],
    touch: { use: "USE", brace: "Brace", dash: "Run", assist: "Find" },
  },
  letter: { brand: "15 APR 1912    /    DELIVERED", to: "TO", name: "John Law Hume", role: "Violin   ·   RMS Titanic", read: "HEAR THE HYMN" },
  music: {
    kicker: "THE LAST HYMN",
    hymn: "Nearer, My God, to Thee",
    tune: "BETHANY    /    LOWELL MASON",
    born: ["Johnann Law Hume Costin was born", "on 8 October 1912."],
    dedication: "For the eight musicians, and for everyone who waited for a letter.",
    back: "Return to lab",
  },
  home: {
    brand: "VERS3DYNAMICS    /    RETURN SIGNAL",
    title: "One more note.",
    lede: "Your letter reached John before the hymn.",
    passage: "Passage    /    %.1f seconds",
    freed: "       ·       One passenger freed from the falls",
    notes: ["G3", "C4", "E4", "G4", "C5", "D5"],
    tip: "Play the six notes     /     ",
    tipWith: { keys: "Press 1–6 or click a waveform", touch: "Tap a waveform" },
    reply: "A reply from the deck",
    log: "Ship survey, history & controls",
    again: "PLAY AGAIN",
  },
  lost: {
    brand: "LINK CLOSED    /    LETTER UNDELIVERED",
    title: "The hymn has begun.",
    lines: ["The first notes reached the lab before you reached John.", "The letter is still in your pocket."],
    rewind: "REWIND THE CROSSING",
    untimed: "Retry without the clock",
    toTitle: "Title screen",
  },
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const tenths = (format, seconds) => format.replace("%.1f", seconds.toFixed(1));
const two = (n) => String(n).padStart(2, "0");

// The time left, as hud.gd's "%02d:%02d" of the seconds rounded up.
const clock = (left) => {
  const t = Math.ceil(Math.max(0, left));
  return `${two(Math.floor(t / 60))}:${two(t % 60)}`;
};

// The passages a click steps through (choose "mode"): against the clock,
// untimed, last call.
const PASSAGES = ["clock", "free", "lastCall"];
const nextPassage = (passage) => PASSAGES[(PASSAGES.indexOf(passage) + 1) % PASSAGES.length];
const passageLabel = (passage) => TEXT.title.passage + (TEXT.title.passages[passage] ?? TEXT.title.passages.clock);
const heading = (passage) => TEXT.playing.headings[passage] ?? TEXT.playing.headings.clock;
const bestLine = (seconds) => (seconds > 0 ? tenths(TEXT.title.best, seconds) : null);

// The brief: the date over the fly-in until 4.6 s, the wireless from 4.26 s
// to 11.42 s, and the link's 57 bars filling by 12.9 s.
const briefIntro = (t) => (t < 4.6 ? Math.min(1, t) * Math.min(1, (4.6 - t) * 1.6) : 0);
function wireless(t) {
  if (!(t > 4.26 && t < 11.42)) return null;
  const age = t - 4.26;
  const [cqd, de, mgy] = TEXT.brief.calls;
  const text = TEXT.brief.wireless + cqd + (age >= 2.64 ? de : "") + (age >= 3.72 ? mgy : "");
  return { text, alpha: smoothstep(0, 0.22, age) * (1 - smoothstep(6.41, 7.16, age)) };
}
const LINK_BARS = 57;
const linkLit = (t) => clamp(Math.ceil((LINK_BARS * t) / 12.9), 0, LINK_BARS);
const skipLabel = (touch) => TEXT.brief.skip + (touch ? TEXT.brief.skipWith.touch : TEXT.brief.skipWith.keys);

// On the deck.
const tag = ({ zone, saved }) => TEXT.playing.port + zone + (saved ? TEXT.playing.cut : "");
const latch = (step) => TEXT.playing.latch[0] + String(step) + TEXT.playing.latch[1];
const catchHint = (touch) => (touch ? TEXT.playing.catchWith.touch : TEXT.playing.catchWith.keys) + TEXT.playing.gold;
const braceLine = ({ grip, touch }) => (grip ? TEXT.playing.brace.held : (touch ? TEXT.playing.brace.touch : TEXT.playing.brace.keys) + TEXT.playing.brace.cue);
const touchPrompt = (prompt) => TEXT.playing.holdUse + prompt;
const distance = (meters) => `${Math.ceil(meters)} m`;
// Along the strip map, aft to bow (s from 3 m to 103 m).
const mapAt = (s) => clamp((s - 3) / 100);
const MAP_TICKS = [0, 0.237, 0.423, 0.626, 0.827, 1];

// The hymn, by its own clock.
const music = (t) => ({
  tune: t < 10 ? Math.min(1, 10 - t) : 0,
  born: t > 28 && t < 41.5 ? clamp(Math.min(t - 28, 41.5 - t) * 0.79) : 0,
  dedication: t > 43 ? clamp(t - 43) * clamp(56 - t) : 0,
  progress: Math.min(1, t / 61),
  fade: t > 56 ? clamp((t - 56) / 4.9) : 0,
});

// The lab.
const summary = ({ elapsed, saved }) => tenths(TEXT.home.passage, elapsed) + (saved ? TEXT.home.freed : "");
const labTip = (touch) => TEXT.home.tip + (touch ? TEXT.home.tipWith.touch : TEXT.home.tipWith.keys);
const tipAlpha = (time) => clamp(time - 4.71);
// A note's glow, from the seconds since it was struck.
const struck = (age) => (age === null || age === undefined ? 0 : Math.max(0, 1 - age * 1.42));
const replyAlpha = (age) => (age === null || age === undefined ? 0 : clamp(1 - age / 4));

// The best crossing, kept in the browser (a store that refuses keeps none).
const BEST_KEY = "vanta.titanic.bestCrossing";
function readBest(storage) {
  try {
    return Number(storage?.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}
function keepBest(storage, seconds) {
  try {
    storage?.setItem(BEST_KEY, String(seconds));
  } catch {
    // Private browsing: the best time lasts the visit.
  }
}

module.exports = {
  BEST_KEY,
  LINK_BARS,
  MAP_TICKS,
  PASSAGES,
  TEXT,
  bestLine,
  braceLine,
  briefIntro,
  catchHint,
  clock,
  distance,
  heading,
  keepBest,
  labTip,
  latch,
  linkLit,
  mapAt,
  music,
  nextPassage,
  passageLabel,
  readBest,
  replyAlpha,
  skipLabel,
  struck,
  summary,
  tag,
  tipAlpha,
  touchPrompt,
  wireless,
};
