# The Logbook and the Ship Survey: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/boat-deck` gains the Godot game's logbook ("What we know", sources, controls) and its ship
survey (twelve stations around the liner, orbited from outside), reached from the title and the lab.

**Architecture:**
- `lib/titanic/survey.js` (CommonJS, pure) holds `survey.gd`'s stations and its camera rules.
- `lib/titanic/game.js` (run mode) gains `api.survey`. While it is open the crossing is paused and the
  camera comes from the survey.
- The page draws the logbook and the survey's panel as HTML, as `hud.gd logbook()` and `survey.gd paint()` do.

**Tech Stack:** three.js 0.185, Obscura, React (Pages Router), node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md` (the milestone order: "survey
and logbook" follows the run). No separate spec: this is a port, and `hud.gd` / `survey.gd` are the authority.

## Global Constraints

- Every line of text and every number comes from `games/folio/game/hud.gd`, `survey.gd` or `main.gd`.
  A value not found there is a ruling.
- Godot `Vector3` positions are three's positions unchanged (Godot's gate (4.55, 1.10, −67.7) is run.js's).
- The free walk and the crossing behave as before; their browser checks stay valid.
- Next.js 16.4 Pages Router: read `node_modules/next/dist/docs/02-pages/` before editing `components/titanic/*`.

## Review Focus

1. **Entering the survey mid-crossing** (from the lab, or before the crossing has begun) must not run
   the crossing's clock or sounds; leaving it returns to the logbook, and from there to where the player was.
2. **Zoom and elevation limits** hold for any input: radius in [0.61, 1.36] × the station's, elevation
   in [0.014, 1.413] when dragged (1.41 from keys).
3. **Browsing wraps**: Previous from the first station goes to the twelfth.
4. **A deck still loading** when "Explore the ship" is pressed: the survey opens once it is ready.
5. **Reduced motion**: no fade on change (Godot: fade 0 when calm).

---

### Task 1: The survey's stations and camera

**Files:** Create `lib/titanic/survey.js`, `tests/titanicSurvey.test.js`.

**Interfaces:**
- Produces: `STOPS` (12 × `{ name, lines: [a, b], target: [x, y, z], radius, angle, elevation, fov }`),
  `createSurvey()`, `change(sv, i, { calm })`, `step(sv, n, { calm })`, `orbit(sv, dx, dy)`, `zoom(sv, f)`,
  `tick(sv, dt, { left, right, up, down, closer, farther })`, `pose(sv)` → `{ position, target, fov, tilt }`,
  `label(sv)` → `"EXTERIOR MODEL     /     01     OF     12"`.

- [ ] Tests: each stop's name and lines are quoted in survey.gd; change wraps (−1 → 11); orbit and zoom clamp;
  pose matches survey.gd's formula; tick moves angle by 1.1/s; calm change has no fade.
- [ ] Run (fail), implement, run (pass). Commit "Port the ship survey's stations and camera".

### Task 2: The survey in the game

**Files:** Modify `lib/titanic/game.js`, `lib/titanic/sound.js`, `tests/titanicSound.test.js`.

- [ ] Test: `bedLevels("survey")` is `{ wind: -33, wash: -31 }` (survey.gd start()).
- [ ] `api.survey`: `open()`, `close()`, `step(n)`, `reset()`, `orbit(dx, dy)`, `zoom(f)`, `keyDown/keyUp`
  through the existing keys, and `hud.survey` while open. The crossing does not tick while open.
- [ ] Commit "Open the ship survey on the deck".

### Task 3: The logbook and the survey's panel

**Files:** Modify `lib/titanic/hudText.js`, `components/titanic/BoatDeck.js`, `styles/BoatDeck.module.css`,
`scripts/boatDeckBrowserChecks.js`, `tests/titanicHudText.test.js`. Create `components/titanic/Logbook.js`.

- [ ] Test: every logbook line is quoted in hud.gd.
- [ ] Title and lab: "Ship survey, history & controls" → the logbook. Logbook: BACK (to where it came
  from), "Explore the ship" → the survey. Survey panel: Previous, Next, Reset view, Back to logbook; drag
  to orbit, wheel to zoom, ←/→/Enter/Space to browse, R to reset, Esc/Backspace to return.
- [ ] Browser check: title → logbook → survey → Next → Back to logbook → BACK.
- [ ] Commit "Show the logbook and the ship survey".

### Task 4: Pictures and the PR

- [ ] `docs/screenshots/boat-deck/survey.jpg`: the logbook and three stations.
- [ ] Update PR #126's body; commit "Add pictures of the survey" and push.
