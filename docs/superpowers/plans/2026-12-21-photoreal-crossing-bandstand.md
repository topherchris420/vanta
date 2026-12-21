# Photoreal crossing, milestone 2: the bandstand — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/boat-deck`, the band plays by the first-class entrance. You walk to John Law Hume, the violinist in the purple scarf, and give him the letter. A quiet beat follows while he reads it, then his reaction, then the hymn in the Godot game's camera shots.

**Architecture:** `lib/titanic/band.js` (pure: the Godot game's band rows converted to the deck's coordinates, the hold-to-give rule, the scene's timeline) is checked in node. `lib/titanic/game.js` loads the musicians' GLBs, drives their animation mixers, and runs the timeline. The letter overlay and captions live in `components/titanic/BoatDeck.js`. Audio uses the Godot game's own recordings.

**Tech Stack:** three.js (GLTFLoader, AnimationMixer), Obscura, React (Next.js 16.4 pages router), node:test.

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md` (goal 2, order of work 3).

## Global Constraints

- Positions, yaws, the hold time (0.89 s) and the reach (2.24 m) come from `games/folio/game/world.gd` and `main.gd`. Godot's `(x, s)` is three's `(x, 0.014, -s)`; yaw in degrees about +Y.
- The letter text is `LETTER` in `games/folio/game/main.gd`, verbatim.
- The quiet beat and reaction are new (the user asked for them): about 4 s in which John lowers his bow and reads before the hymn starts.
- No new gameplay beyond the slice; the Godot game stays the shipped game until the Obscura edition reaches its ending.

## Review Focus

1. Giving the letter while walking away: releasing the key or leaving reach must let the hold fall back (Godot: 1.32 per second). Test in Task 2.
2. Reduced motion: the hymn's moving shots must hold still frames instead of flying. Test in Task 2.
3. Audio before a user gesture: the hymn must not throw when the context is suspended. Task 3 checks `AudioContext.resume()` on the first key.
4. Phones: no keyboard. A visible button gives the letter when in reach. Task 3.
5. A musician model failing to load must not stop the deck. Test in Task 1.

---

### Task 1: The band plays at the bandstand

**Files:**
- Create: `lib/titanic/band.js`, `public/titanic/cast/{violin_scarf,violin,violin_lead,cello,cello_young,bass}.glb` (copied from `games/folio/game/geo/`)
- Modify: `lib/titanic/game.js` (load the band, tick mixers, expose `window.__boatDeck.band`)
- Test: `tests/titanicBand.test.js`

**Interfaces:**
- Produces: `BAND: Array<{ role, position: [x, y, z], yaw }>` (radians), `JOHN` (the violin_scarf row), `loadBand({ loader, url = (role) => string }) -> Promise<{ group, musicians: Array<{ role, root, mixer, actions }> }>`, where a model that fails to load is left out.

- [ ] Failing tests: six rows; John at (5.72, 0.014, −103.54) with yaw 144°; all within 4 m of John; `loadBand` with a loader that rejects one role resolves with five musicians.
- [ ] Implement; tests pass; build; the bandstand view shows the band; commit.

### Task 2: The letter, the quiet beat, the reaction, the hymn

**Files:**
- Modify: `lib/titanic/band.js` (`giveProgress(previous, { held, near, dt }) -> number`, `SCENE` timeline: `{ quiet: 4.0, hymn: 61 }`, `hymnShot(t, { still }) -> { position, target, fov }` from `main.gd` `hymn_shot`), `lib/titanic/game.js` (states walk → letter → quiet → hymn; band switches to "idle" on delivery and back to "play" for the hymn), `components/titanic/BoatDeck.js` (letter overlay, prompt, captions)
- Test: `tests/titanicBand.test.js`

- [ ] Failing tests: hold reaches 1 after 0.89 s in reach and held; falls back at 1.32/s when released; stays 0 out of reach; `hymnShot(5)` equals main.gd's first shot at u = 5/10.67; `hymnShot(t, { still: true })` is constant within each shot.
- [ ] Implement; tests pass; pictures of the letter, the quiet beat and two hymn shots; commit.

### Task 3: Sound and touch

**Files:**
- Create: `public/titanic/sound/{hymn,paper,crowd,wind,wash}.ogg` (from `games/folio/game/sound/`)
- Modify: `lib/titanic/game.js` (WebAudio: the deck's wind and wash looped, paper on giving, the hymn at the hymn), `components/titanic/BoatDeck.js` (a "Give the letter" button in reach on touch)

- [ ] Build; headless run with the hymn reached by `window.__boatDeck.skipTo("hymn")` raises no errors; commit; push.
