# The run, ported: A Name in October's crossing on Obscura

Status: Approved under the crossing's design ("Make it the game", 2026-12-21). It is the
"rest of the story" step in that design's order of work.

Parent design: `docs/superpowers/specs/2026-12-21-photoreal-crossing-design.md`.

## Intent

Today the Obscura edition plays only the end of the story: walk to the band, give the
letter, the quiet beat, the hymn. This step ports the rest of the Godot game's crossing
onto `/boat-deck`, so one sitting plays from the title to the lab's sixth note:

- the title and its passage modes;
- the brief's fly-in;
- the 112-second run along the port boat deck, which can be lost;
- the letter, the quiet beat and the hymn (already ported);
- the return to the lab, with the six notes and the reply to "1612".

The free walk stays as a second way onto the deck.

## Goals

1. **The run plays as the Godot game plays it.** Same stations, order, hold times, gate
   meter, lurches and brace, blackout, loose luggage, runners, voices, notices and clock.
   The design's non-goal still holds: no new gameplay. Every number comes from
   `games/folio/game/{main,world,passage,soundscape,hud}.gd`.
2. **The crowd is on the deck.** The fear, run and trapped passengers, the gate seaman
   and the two folio carriers use the Godot game's own rigs, lit by Obscura.
   - Each person casts a lamp shadow, as a capsule in the traced shadow rays.
   - People beyond 45 m are not drawn, as in the Godot game.
3. **The props work.**
   - The valve wheel turns and the manometer needle falls.
   - The gate swings open.
   - The line is cut away.
   - Five trunks slide across the deck.
   - Steam crosses the deck at the valve, as lit motes, until it is shut off.
4. **The sound follows the Godot mix.** It adds the voices, the run's one-shots placed in
   space, the steam bed, and the waltz muffled until you near the band.
5. **The lab** is a full-screen page. It shows the six waveforms. Keys 1–6 or clicks play
   the notes; the sixth plays itself at 5 s, and "1612" draws a reply.

## Non-goals (this sitting)

- **The ship survey, the logbook, the studio's 1912 code and the Godot fallback.** These
  are the next sitting.
- **The ship's trim by the head and the rising sea.** The Godot game tilts its sea mesh
  from about 3° to 9° and raises it 5 m over the run. Obscura's sea is part of the sky
  shader, so this needs a sea surface that meets the hull: engine work. Until then the deck
  stays level, and the run's sky is turned to 02:03 a.m.
- **Sparks at a lurch, breath vapour and the gold scan lines on the deck.** These are
  Godot shader effects. The HUD's task marker (the destination's direction and distance)
  takes the scan's place.
- **Gamepad.** The page has keyboard, mouse and touch; a gamepad comes with the survey.

## Approaches

- **A. Pure rules module plus thin wiring (chosen).**
  - `lib/titanic/run.js` holds the run's rules as pure functions of state, input and time.
    It returns the sounds, voices and notices each step causes, so it is checked in node
    like `band.js`.
  - `crowd.js` holds the people's places and motion.
  - `game.js` draws, and the page shows the HUD.
  - Costs a translation layer (events) between rules and sound, but every rule is tested.
- B. Port `main.gd` into `game.js` directly. Faster to type, but the rules would only be
  checkable in a browser, on a software GPU that draws a frame every few seconds.
- C. Run the Godot build's logic and feed Obscura its camera. This is two engines in one
  page, and the WASM export is 30 MB.

## Decisions taken by the builder

- **Run mode beside the free walk.** `createBoatDeck` takes `mode: "walk" | "run"`. The
  run's phases are:
  - brief → run → letter → quiet → hymn → return;
  - lost, when the clock runs out.
- **Godot's speeds in the run, the deck's own grid for collisions.**
  - Walking is 3.19 m/s, sprinting 5.8 and bracing 1.43.
  - The barriers from `world.gd`'s `collide` are applied after the walk grid: the port
    deck's width, the steam until the valve is shut, the gate until it opens.
- **Coordinates.** Godot's `(x, s)` is three's `(x, -s)`, as `band.js` already has it.
- **The crowd.** Each role's GLB is loaded once and cloned with SkeletonUtils. A person's
  mixer is advanced only while they are drawn.
- **Steam.** About 24 lit motes on the Godot spray's path. This needs no engine change:
  the bridge's `particles()` already exists.
- **Blackout.** The bridge scales every lamp's candela and every glow's nits by
  `1 − blackout`. Both are read each frame already.
- **The sky's clock.** In the run, the sky's clock is 8580 s past its 11:40 p.m. start,
  which is 02:03.
- **The HUD.** HTML over the canvas, in new components beside `BoatDeck.js`. The texts are
  the Godot HUD's own, in its spacing (`"Steam isolated    /    Keep moving"`).
- **Best time.** Kept in `localStorage`, as the Godot game keeps it in its save.

## Anti-goals

- A run that only works in node: each phase must be reached in the headless browser check.
- Breaking the free walk's checks or pictures.

## Left to the builder

Mote sizes and opacity for the steam, judged by pictures. The HUD's exact CSS. How the page
lays the lab's waveforms out on a phone.
