const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const hud = require("../lib/titanic/hudText");

const HUD_GD = fs.readFileSync(path.join(__dirname, "../games/folio/game/hud.gd"), "utf8");
const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

const strings = (value) => (typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : Object.values(value).flatMap(strings));

test("every line the crossing puts on screen is hud.gd's, verbatim", () => {
  const lines = strings(hud.TEXT);
  assert.ok(lines.length > 50);
  for (const line of lines) assert.ok(HUD_GD.includes(`"${line}"`), `not in hud.gd: ${JSON.stringify(line)}`);
});

test("the clock reads minutes and seconds rounded up, as hud.gd's %02d:%02d", () => {
  assert.equal(hud.clock(112), "01:52");
  assert.equal(hud.clock(59.2), "01:00");
  assert.equal(hud.clock(9.01), "00:10");
  assert.equal(hud.clock(0.3), "00:01");
  assert.equal(hud.clock(0), "00:00");
});

test("the passage: its label on the title, and the order a click steps through (choose mode)", () => {
  assert.equal(hud.passageLabel("clock"), "Passage     /     Against the clock    ·    112 s");
  assert.equal(hud.passageLabel("lastCall"), "Passage     /     Last call    ·    49 s");
  assert.equal(hud.passageLabel("free"), "Passage     /     Untimed   ·   optional guide");
  assert.equal(hud.nextPassage("clock"), "free");
  assert.equal(hud.nextPassage("free"), "lastCall");
  assert.equal(hud.nextPassage("lastCall"), "clock");
  assert.equal(hud.heading("clock"), "BEFORE THE HYMN");
  assert.equal(hud.heading("lastCall"), "LAST CALL");
  assert.equal(hud.heading("free"), "OPEN PASSAGE");
});

test("the best crossing, to a tenth of a second, and only once there is one", () => {
  assert.equal(hud.bestLine(41.26), "BEST CROSSING    /    41.3 s");
  assert.equal(hud.bestLine(0), null);
});

test("the brief: the date fades in and out by 4.6 s, the wireless spells its call, the link fills by 12.9 s", () => {
  assert.equal(hud.briefIntro(0), 0);
  near(hud.briefIntro(0.5), 0.5);
  assert.equal(hud.briefIntro(2), 1);
  near(hud.briefIntro(4.4), 0.32);
  assert.equal(hud.briefIntro(4.7), 0);
  assert.equal(hud.wireless(4), null);
  assert.equal(hud.wireless(4.5).text, "WIRELESS   /   C Q D");
  assert.equal(hud.wireless(4.26 + 2.7).text, "WIRELESS   /   C Q D    D E");
  assert.equal(hud.wireless(4.26 + 3.8).text, "WIRELESS   /   C Q D    D E    M G Y");
  assert.equal(hud.wireless(4.26 + 3.8).alpha, 1);
  assert.equal(hud.wireless(11.5), null);
  assert.equal(hud.linkLit(0), 0);
  assert.equal(hud.linkLit(6.45), 29);
  assert.equal(hud.linkLit(13), 57);
  assert.equal(hud.skipLabel(false), "Skip   /   Enter");
  assert.equal(hud.skipLabel(true), "Skip   /   Tap");
});

test("on the deck: where, the latch, the brace cue and the hold prompt", () => {
  assert.equal(hud.tag({ zone: "AMIDSHIPS", saved: false }), "PORT    /    AMIDSHIPS");
  assert.equal(hud.tag({ zone: "1ST CLASS", saved: true }), "PORT    /    1ST CLASS    /    LINE CUT");
  assert.equal(hud.latch(1), "LATCH    /    1 OF 2");
  assert.equal(hud.catchHint(false), "Press E in the gold band");
  assert.equal(hud.catchHint(true), "Tap in the gold band");
  assert.equal(hud.braceLine({ grip: false, touch: false }), "HOLD SPACE    /    BRACE FOR IMPACT");
  assert.equal(hud.braceLine({ grip: false, touch: true }), "BRACE    /    BRACE FOR IMPACT");
  assert.equal(hud.braceLine({ grip: true, touch: false }), "BRACED");
  assert.equal(hud.touchPrompt("Shut the steam valve"), "Hold Use   /   Shut the steam valve");
  assert.equal(hud.distance(10.2), "11 m");
  near(hud.mapAt(53), 0.5);
  assert.equal(hud.mapAt(200), 1);
});

test("the hymn: the tune's name, the birth, the dedication and the fade, on hud.gd's times", () => {
  assert.equal(hud.music(5).tune, 1);
  near(hud.music(9.5).tune, 0.5);
  assert.equal(hud.music(10).tune, 0);
  assert.equal(hud.music(27).born, 0);
  assert.equal(hud.music(35).born, 1);
  near(hud.music(28.5).born, 0.395);
  assert.equal(hud.music(42).dedication, 0);
  assert.equal(hud.music(50).dedication, 1);
  near(hud.music(30.5).progress, 0.5);
  assert.equal(hud.music(55).fade, 0);
  near(hud.music(58.45).fade, 0.5);
});

test("the lab: the summary, the tip after 4.71 s, a struck note's glow and the reply's fade", () => {
  assert.equal(hud.summary({ elapsed: 57.34, saved: false }), "Passage    /    57.3 seconds");
  assert.equal(hud.summary({ elapsed: 57.34, saved: true }), "Passage    /    57.3 seconds       ·       One passenger freed from the falls");
  assert.equal(hud.labTip(false), "Play the six notes     /     Press 1–6 or click a waveform");
  assert.equal(hud.labTip(true), "Play the six notes     /     Tap a waveform");
  assert.equal(hud.tipAlpha(4), 0);
  near(hud.tipAlpha(5.21), 0.5);
  assert.equal(hud.struck(null), 0);
  near(hud.struck(0.25), 0.645);
  assert.equal(hud.struck(2), 0);
  assert.equal(hud.replyAlpha(null), 0);
  near(hud.replyAlpha(1), 0.75);
  assert.equal(hud.replyAlpha(5), 0);
});

test("the best time is kept in the browser and survives a store that refuses", () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) };
  assert.equal(hud.readBest(storage), 0);
  hud.keepBest(storage, 57.3);
  assert.equal(hud.readBest(storage), 57.3);
  assert.equal(store.get(hud.BEST_KEY), "57.3");
  const refusing = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(hud.readBest(refusing), 0);
  assert.doesNotThrow(() => hud.keepBest(refusing, 40));
  assert.equal(hud.readBest(null), 0);
});

test("the logbook: what we know, the sources and the crossing's controls, as hud.gd's logbook()", () => {
  const log = hud.TEXT.log;
  assert.equal(log.brand, "LOGBOOK    /    01");
  assert.equal(log.title, "What we know");
  assert.equal(log.paragraphs.length, 3);
  assert.ok(log.paragraphs.every((rows) => rows.length === 3));
  assert.equal(log.sources.length, 2);
  assert.deepEqual(log.controls[0], ["Walk", "W A S D"]);
  assert.ok(log.controls.every((row) => row.length === 2));
  assert.equal(log.notes.length, 4);
  assert.equal(hud.TEXT.title.log, "Ship survey, history & controls");
  assert.equal(hud.TEXT.home.log, "Ship survey, history & controls");
});
