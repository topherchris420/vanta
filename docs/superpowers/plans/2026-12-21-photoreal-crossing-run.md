# The Run, Ported: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/boat-deck` plays A Name in October from the title to the lab's sixth note. The
path is: the title, the brief's fly-in, the 112-second run, the letter, the quiet beat, the
hymn, the return. The run can also be lost.

**Architecture:**
- `lib/titanic/run.js` holds the Godot run's rules as pure functions. It returns events
  (sounds, voices, notices).
- `lib/titanic/crowd.js` holds the people, runners and trunks, as data and pure motion.
- `lib/titanic/sound.js` gains placed one-shots, a voice and the run's beds.
- `lib/titanic/game.js` wires these to Obscura in a new `mode: "run"`.
- The page shows the HUD, the lost card and the lab as HTML.

**Tech Stack:** three.js 0.185 (GLTFLoader, SkeletonUtils), Obscura (WebGPU), Web Audio, React (Pages Router), node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-photoreal-crossing-run-design.md` (under `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md`).

## Global Constraints

- Every rule's number and every line of text comes from `games/folio/game/*.gd`. A value
  not found there is a ruling.
- Godot `(x, s)` → three `(x, -s)`. Heights are unchanged. Godot's heading is three's yaw.
- **Static export.** Next.js 16.4: read `node_modules/next/dist/docs/02-pages/` before
  editing `components/titanic/*`.
- **The free walk (`mode: "walk"`) behaves as before.** Its browser check and its pictures
  stay valid.
- **Reduced motion (`prefers-reduced-motion`) zeroes camera shake, bob and roll**, as
  Godot's `calm` does.
- **Speed.** People beyond 45 m are not drawn, and at most 64 capsules are sent.
- **Assets.** Sounds ship as `.ogg` and `.m4a`, the existing convention. Cast GLBs are
  copied unmodified from `games/folio/game/geo/`.

## Review Focus

1. **Frame-rate independence.** The run must give the same result at 10 fps (dt capped at
   0.1) as at 60.
   - Holds, the clock and the meter must not skip a threshold.
   - Each milestone fires once.
   - Task 1 tests a 112 s run stepped at dt 0.1 and at dt 1/60.
2. **Ending the run twice.** Finishing the give and losing on the same frame, or a hit
   after delivery, must yield exactly one ending. Task 1 pins `step` after `phase` leaves
   "play".
3. **Holding through a phase change.** E held from the valve into the gate must not lift
   the gate in timed mode, where the gate needs the meter. Task 1 pins it.
4. **A role GLB that 404s.** The crowd must load without that role. Task 4's `loadCrowd`
   test uses a failing loader.
5. **Restarting.** "Rewind the crossing" after a loss, or after the lab, must reset:
   - the run;
   - the crowd's runners and trunks;
   - the props;
   - the lamps;
   - the mixer.

   Task 4 pins `reset` through the API in a node-level fake. Task 5's browser check plays
   it.

---

### Task 1: The run's rules

**Files:**
- Create: `lib/titanic/run.js`
- Test: `tests/titanicRun.test.js`

**Interfaces:**
- Consumes: `crowd.js` (Task 2) for runner and trunk positions. Task 1 is written against
  stubs passed in `step`'s `world` argument, so it does not wait for Task 2.
- Produces:
  - `RUN = { time: 112, lastCall: 49, start: { x: 2.79, z: -3.28, yaw: -0.083, pitch: 0.013 } }`
  - `STATIONS = { wheel: [3.77,1.20,-27.45], gate: [4.55,1.10,-67.7], hume: [5.72,1.43,-103.54], falls: [2.87,0.57,-47.75] }`
  - `createRun({ mode = "clock" | "lastCall" | "free" }) -> run`. A plain object; `run.phase` is "play", "delivered" or "lost".
  - `goal(run, [x, z]) -> { target: "valve"|"line"|"gate"|"john", objective, prompt, destination, meters, action }`
  - `step(run, input, dt, world) -> events[]`
    - `input = { use, brace, move: [x, y], run: bool, where: [x, z], moved: metres, guide: bool }`
    - `world = { runners: [[x, z], ...], trunks: [{ i, x, z, life }], blackoutDone }`
    - Event shapes:
      - `{ sound: key, db, rate = 1, at?: [x,y,z], loop?: true }`
      - `{ say: key, words, seconds }`
      - `{ notice: text, seconds }`
      - `{ stop: key }`
      - `{ end: "delivered" | "lost" }`
  - `press(run) -> events[]`: the press edge of use, which catches the gate meter.
  - `barrier(run, [x, z]) -> [x, z]`
  - `speedFor(run, input) -> m/s`
  - `blackout(run) -> 0..0.974`
  - `progress(run, s) -> 0..1`
  - `cameraOffsets(run, { calm }) -> { y, pitch, yaw, roll, fov }`
  - `guide(run, [x, z]) -> [dx, dz] | null`
  - `meter(run) -> 0..1`

- [ ] **Step 1: Write the failing tests** in `tests/titanicRun.test.js`:
  - `stations and start come from the Godot game`. Check the start and the `STATIONS`
    values exactly as listed above.
  - `the valve comes first and blocks the deck at the steam`:
    - `goal` at the start is valve, with objective "Stop the steam" and prompt "Turn the
      red valve".
    - `barrier(run, [3, -40])` gives `z = -27.86`.
  - `holding use at the valve shuts it in 2.14 s`. Step at the wheel with `use: true` for
    2.14 s at dt 1/60. The result:
    - pressure is 1;
    - a notice "Steam isolated    /    Keep moving";
    - sounds `hit` (-8 dB, rate 0.61, at the wheel) and `crossing` (-8 dB);
    - the goal becomes gate.
  - `the line is optional and gives 14 s`. At `[2.87, -45]` with the valve shut, the goal
    is line ("Free the passenger  ·  Optional", "Cut the line"). Holding 2.38 s then gives:
    - `left` up by 14 (minus the time spent);
    - the notice "Line cut    /    He’s free    +14 s";
    - `run.saved` true.
  - `free passage gives no time for the line`. Mode "free", the same hold: no change to
    `left`; the notice is "Line cut    /    He’s free".
  - `the gate meter`. At the gate in timed mode:
    - `meter(run)` is `0.5 + 0.5*sin(3.48*run.clock)`.
    - A `press` inside |m − 0.5| ≤ 0.196 raises `gate` by 0.337.
    - A press outside costs 1.25 s and gives the notice "Wait for the needle to reach the
      gold band".
    - A second press within 0.24 s is ignored.
    - Two catches set the push, and the gate then opens at 0.89/s. On opening:
      - the notice "Passage clear    /    Follow the waltz";
      - the barrier at `z = -67.21` is lifted.
  - `holding through does not lift a timed gate`. With `use` held from the valve's finish
    into the gate, `gate` stays 0 until two presses catch.
  - `free passage lifts the gate by holding`. 0.53/s.
  - `giving the letter`. At HUME, hold for 0.89 s: an event `{ end: "delivered" }` and
    `run.phase` "delivered". Let go at 0.5: `give` falls at 1.32/s.
  - `the clock runs out`. Step 112 s of standing still in clock mode: exactly one
    `{ end: "lost" }`, and the steps after it return `[]`.
  - `last call is 49 s`.
  - `voices by distance`. Walk `s` from 3 to 100 in steps of 0.5. The voices come once
    each, in order:
    - steward at 6.7;
    - plea at 39;
    - gate at 58;
    - hurry at 74.

    Each carries its Godot words and seconds (6.8, 4.1, 3.09, 5.6).
  - `lurches`.
    - Crossing s = 12 gives `steel` (-8 dB, rate 1.012) and a 2.62 s warning.
    - After it, without brace:
      - `left` down 4;
      - the notice "Thrown off balance    −4 s";
      - a sidestep of (−2.42, +2.88) in (x, z).
    - With brace: the notice "Footing held" and no cost.
    - The lurch at 79 starts the blackout. `blackout(run)` is 0 at age 0, 0.974 at age 3,
      and 0 at age 9. The notice "Lights out    /    Follow the sound of the strings"
      comes at age 1.53.
  - `a hit is not repeated within 1.56 s`.
  - `loose luggage hits`. A trunk at |dz| < 0.62 and |dx| < 0.84 gives "Loose luggage
    −3 s", once while harm waits.
  - `runners`. One `boot2` (-13 dB, rate 0.87) per runner within 1.85 m, once each.
  - `the waltz is ending`. Crossing `left` < 22 gives the notice "The waltz is ending" and
    `signal` (-12 dB, rate 0.82). Below 9 it gives `signal` (-10 dB, rate 1.24).
  - `speeds`: walk 3.19, sprint 5.8, brace 1.43.
    - Stamina drains at 0.112/s while sprinting.
    - At 0, fatigue holds until stamina passes 0.35.
    - Stamina recovers at 0.164/s.
  - `frame-rate independence`. A scripted run (walk to each station at 3 m/s, hold, press
    on the meter's peaks) stepped at dt 0.1 and at dt 1/60 gives the same milestones in the
    same order and `left` within 0.2 s.
  - `the guide`. In free mode, `guide` from the start points toward `COURSE[1]` =
    `(2.53, -12.9)`. It is null in clock mode.

- [ ] **Step 2: Run it to see it fail.**
  Run: `node --test tests/titanicRun.test.js`
  Expected: FAIL, `Cannot find module '../lib/titanic/run'`.

- [ ] **Step 3: Implement `lib/titanic/run.js`** (CommonJS, like `band.js`).
  - **Rules.** From `main.gd`:
    - `update_goal`, `attempt` (→ `press`), `interact`, `lurch`, `hit`;
    - `event_track` (→ `step`'s events);
    - `gameplay`'s clock, stamina and sidestep;
    - `scene_progress`;
    - `aim()`'s offsets (→ `cameraOffsets`).
  - **Barriers** from `world.gd` `collide`: x in [0.47, 10.18] and s in [1.25, 116.9].
  - **Guide.** `COURSE` from `passage.gd`, following `track`'s step rule. The guide does
    not rejoin through A\*, because the walk grid slides.
  - **The run's own clock.** `run.clock` advances by dt in `step`, and `meter` reads it.
  - **Units.** Times are in seconds; `left` is clamped at 0.

- [ ] **Step 4: Run the tests.** `node --test tests/titanicRun.test.js`. Expected: PASS.

- [ ] **Step 5: Commit** `git add lib/titanic/run.js tests/titanicRun.test.js && git commit -m "Port the run's rules from the Godot game"`

---

### Task 2: The crowd, the trunks and the props

**Files:**
- Create: `lib/titanic/crowd.js`
- Modify: `lib/titanic/ship.js`. The `LATER` props become `loaded.props` (Wheel,
  Manometer, Gate, Line, LooseTrunk, Stand), not static. PersonalEffects, Trunks and Tender
  stay out.
- Copy: `games/folio/game/geo/{traveller,steward,lady_pearl,passenger,lady,seaman,lady_alt,passenger_alt,player,concert}.glb` → `public/titanic/cast/`
- Test: `tests/titanicCrowd.test.js`, and `tests/titanicBoatDeck.test.js` (props).

**Interfaces:**
- Produces:
  - `PEOPLE`: 38 rows `{ role, position: [x, 0.014, -s], yaw, pose: "fear", scale }`, from
    `build_people`. Scale is fixed per row by a hash in [0.916, 1.047].
  - `TRAPPED`: passenger at FALLS, 157°.
  - `GATE_MAN`: seaman at (1.12, -68.9), 209°.
  - `GUESTS`: player at (9.23, -101.36), 38°, scale 0.976; and concert at
    (7.66, -105.04), 132°, scale 1.023.
  - `RUNNERS`: 12 `{ role, x, s0, limit, speed, progress }`.
  - `TRUNKS`: 5 `{ rest, x0, clearance, i }` from `build_debris`.
  - `ROLES`: the 10 role names.
  - `runnerAt(runner, t, { saved }) -> { x, z, inRange }`, as in `update_ship`'s runner
    loop. The block-avoidance term is replaced by the walk grid's `nearestOpen` in
    game.js.
  - `trunkTrigger(trunk, cameraZ) -> bool` (`1 < rest + cameraZ < 4`).
  - `trunkPose(trunk, life) -> { x, y, z, yaw, pitch, roll }`.
  - `trappedAt(base, freedFor) -> [x, z]`: walking aft at 2.15 m/s toward x 3.84 at
    1.61 m/s.
  - `shove([x, z], people) -> [x, z]`: gaps 0.412, or 0.595 for the band.
  - `capsules(people, eye, max = 64) -> Float32Array`. Nearest first, from 0.15 m to
    1.55 m × scale, radius 0.2.
  - `drawn(person, eye) -> bool`: within 45.2 m.
  - `loadCrowd({ load, clone, mixerFor }) -> { people }`. A role that will not load is
    left out.

- [ ] **Step 1: Write the failing tests:**
  - `the crowd is the Godot game's`:
    - 38 people, the first a steward at (1.92, -7), −32°;
    - 12 runners;
    - 5 trunks with rests [12.94, 33.94, 49.25, 71.91, 89.73].
  - `runners run aft and loop`. At t = 0 and later times, `runnerAt` gives s in
    [limit − 5, s0].
    - Near FALLS (|s − 47.75| < 2.35) and not saved, x is pushed by up to 1.86.
    - `inRange` is false past the loop's end.
  - `a trunk triggers between 1 and 4 m and slides to the rail`:
    - pose x goes from x0 to 0.546;
    - z goes from −rest to −rest − clearance at life 2.65;
    - it rebounds after.
  - `shove keeps 0.412 m from a person`.
  - `capsules: nearest 64, 8 floats each`.
  - `loadCrowd without one role`. The loader rejects "lady"; every other person loads and
    no lady is in the result.
  - `ship props are kept and movable` (titanicBoatDeck test, source-level). `ship.js`
    exports `PROPS` = ["Wheel", "Manometer", "Gate", "Line", "LooseTrunk", "Stand"], and
    `LATER` keeps PersonalEffects, Trunks and Tender.
- [ ] **Step 2: Run it to see it fail.** `node --test tests/titanicCrowd.test.js`. Expected:
  FAIL, cannot find module.
- [ ] **Step 3: Implement `crowd.js`; change `ship.js`; copy the GLBs.**
  - In `ship.js`, each prop is kept as a `Group` named after it, at its own pivot. The
    pivot comes from its bounding box (Wheel about its centre on x; Gate about its hinge
    edge at the box's min x). Its meshes are not static.
- [ ] **Step 4: Run the tests and `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** "Seat the crowd, the runners and the loose luggage; keep the run's props".

---

### Task 3: The run's sound

**Files:**
- Transcode: `games/folio/game/sound/{steward,plea,gate,hurry,mission,return,lab,sixth,crossing,shift,calls,scream,cry,hit,gear,steel,steam,boot0,boot1,boot2,boot3,wireless,pulse}.ogg`.
  Each goes to `public/titanic/sound/*.ogg` (copied) and `*.m4a` (ffmpeg AAC 96k).
- Modify: `lib/titanic/sound.js`
- Test: `tests/titanicSound.test.js`

**Interfaces:**
- Produces, on the mixer:
  - `one(key, { db = -9, rate = 1, at = null, loop = false })`. When placed, the level is
    `min(-1, db + 20·log10(4.4/d))`, silent beyond 38 m, panned like the band. It returns
    a handle `{ stop() }`.
  - `say(key)`: one voice at a time, at −2 dB for mission and return and +0.3 dB for the
    rest. It ducks the crowd by 5 dB and the waltz by 4.5 dB while sounding.
  - `listener({ position, yaw })`: called each frame.
  - `stopAll()`
- Beds:
  - `bedLevels("brief")`: wind −22, wash −29 (rate 0.82), pulse −27, crowd −28, waltz −29.
  - `bedLevels("run", { s, progress, left, pressure })`, from `forward_mix`:
    - crowd: `−15.3 + 2.4·sin(0.21 s) − 6.2·smoothstep(79, 102, s)`;
    - wind: `−23.1 + 3·progress`;
    - wash: `−27 + 4·progress`;
    - pulse: `−30 + 13·max(0, 1 − left/35)`;
    - waltz: `lerp(−18.7, −1.7, smoothstep(8, 98, s))`;
    - steam: `−11 − 21·pressure` placed at (3.75, 0.8, −28.27) while pressure < 0.998 and
      |28 − s| < 16.
  - The waltz gets a low-pass at `lerp(3250, 17160, near)` Hz, with `near =
    1 − smoothstep(5, 89, distance to HUME)`, panned at 0.61 × the band's pan ×
    (0.57 + 0.43·near).
  - `"lost"`: hymn −9. `"return"`: no beds.
  - Every key in `KEYS` must exist in `public/titanic/sound`.
- [ ] **Step 1: Write the failing tests** (fake AudioContext, as in the file now):
  - `placed one-shots fall off with distance`: at 4.4 m `db = min(-1, db)`; at 8.8 m
    `db − 6.02`; at 40 m nothing starts.
  - `a voice ducks the crowd by 5 dB`.
  - `run beds follow forward_mix`. At s = 50, progress 0.4, left 60, pressure 1: the values
    above, and no steam.
  - `the steam bed sounds near the valve until it is shut`.
  - `every key has both files`. Reads `public/titanic/sound`.
- [ ] **Step 2: Run it to see it fail.**
- [ ] **Step 3: Transcode the sounds and implement.**
- [ ] **Step 4: Tests pass; `npm test`.**
- [ ] **Step 5: Commit** "Give the run its voices, its placed sounds and its mix".

---

### Task 4: The run in the game

**Files:**
- Modify: `lib/titanic/game.js`, `lib/titanic/band.js` (`hymnParts`)
- Test: `tests/titanicBoatDeck.test.js`, `tests/titanicBand.test.js`

**Interfaces:**
- `createBoatDeck({ ..., mode = "walk", passage = "clock" })`. Run mode starts in
  "brief"; story phases are "brief" | "run" | "letter" | "quiet" | "hymn" | "return" |
  "lost".
- API additions:
  - `begin({ passage })`: restart the run, the same as Rewind.
  - `skip()`: from brief to run.
  - `press()`: the use key's down edge.
  - `brace(held)`.
  - `chime(i)`, for 0–5.
  - `hud` (getter): `{ phase, left, objective, prompt, hold, action, meter, catching, gearStep, notice, subtitle, stamina, braceCue, marker: { x, y, ahead, meters }, elapsed, saved, passage, best }`.
- `onStory` also carries `mode`.
- `band.js` gets `hymnParts(t) -> [{ clip: "play"|"idle", speed }]` × 6 (`score_hymn`):
  - starts [0, 1.76, 28.77, 1.76, 14.65, 10.61];
  - ends 42.1 for i = 2 and 58.38 for the rest;
  - speed `0.553 + 0.059·sin(0.38 t + 0.18 i)` while playing, 0.84 idle.
- The brief's shot is `briefShot(t)` in `band.js`, from `brief_shot`:
  - position `(−131 + 108a, 10.2 + 1.6a, −163 + 138a)`;
  - target (11, 2.3, −76);
  - fov `47 + 10a`, with `a = smoothstep(0, 12.5, t)`;
  - the mission voice at 0.68 s, wireless at 4.26, shift at 10.8, and the run at 12.97.
- [ ] **Step 1: Write the failing tests.**
  - `hymnParts`: at t = 0, i = 0 plays and i = 2 idles; at 30, all play; at 50, i = 2
    idles.
  - `briefShot` endpoints.
  - Source-level (titanicBoatDeck): `game.js` is checked as source text.
    - It imports run.js and crowd.js.
    - The bridge's light scales candela by `(1 - blackout)`.
    - `capsules` is in the bridge.
    - The run's frame time offset is 8580.
- [ ] **Step 2: Run to see them fail.**
- [ ] **Step 3: Implement.**
  - Load the crowd beside the band, and cull by `drawn`.
  - Advance each mixer only while its person is drawn.
  - Pose the props each frame:
    - Wheel x-rotation `13.2·pressure`;
    - Manometer `lerp(1.94, −2.13, pressure)` with its jitter;
    - Gate y-rotation `1.51·gate`;
    - Line hidden once saved;
    - each trunk at its pose.
  - Steam motes: 24, from `world.gd`'s spray path, in `bridge.particles`.
  - Blackout scales lamps and glows.
  - The camera uses `cameraOffsets`. Movement goes through `speedFor`, the walk grid,
    `barrier` and `shove`.
  - John turns toward the player within 3.32 m outside the hymn, and is reset to his seat
    at the letter.
  - In run mode the hymn ends in "return", and the engine stops drawing in "return" and
    "lost".
- [ ] **Step 4: Tests pass; `npm test`; `npm run build`.**
- [ ] **Step 5: Commit** "Play the run on Obscura: brief, crowd, props, steam, blackout".

---

### Task 5: The HUD, the lost card and the lab

**Files:**
- Create: `components/titanic/RunHud.js`, `components/titanic/Lab.js`
- Modify:
  - `components/titanic/BoatDeck.js`: the title gets "Cross to 1912", the passage
    choice, "Walk the deck" and the best time;
  - `styles/BoatDeck.module.css`;
  - `scripts/boatDeckBrowserChecks.js`.

**Interfaces:**
- Texts verbatim from `hud.gd` `title`, `brief`, `playing`, `music`, `home` and `lost`.
- Keys:
  - E or click uses, and Space braces;
  - Q follows the signal in Untimed, and 1–6 play the chimes;
  - Enter skips the brief;
  - P or Escape exits pointer lock.
- Touch buttons: Use, Brace, Sprint and Find.
- [ ] **Step 1: Extend the browser check** (failing until the page is built). In run mode
  it:
  - opens `/boat-deck?run`, waits for "brief", skips, and sees "run" with a timer;
  - teleports to the wheel and holds E 2.4 s, then sees pressure 1;
  - skips to "lost" via `skipTo` and sees the lost card text "The hymn has begun.";
  - skips to "return", presses 1, 6, 1, 2, and sees "A reply from the deck";
  - takes pictures "run-start", "run-steam", "run-crowd" and "lab".
- [ ] **Step 2: Run the check against the current build to see it fail.**
- [ ] **Step 3: Implement the components and the title.**
- [ ] **Step 4: `npm test`, `npm run build`, then the browser check passes.**
- [ ] **Step 5: Commit** "Show the run: title, brief, HUD, lost card and the lab".

---

### Task 6: Evidence and the PR

- [ ] Pictures to `docs/screenshots/boat-deck/run.jpg`:
  - the start;
  - the steam at the valve;
  - the crowd under the lamps, with their shadows;
  - the gate meter;
  - the blackout;
  - the lab.
- [ ] Update PR #126's body: add "The run" and the test count.
- [ ] Commit "Add pictures of the run" and push.
