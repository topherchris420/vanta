# Product

<!-- impeccable:product-schema 1 -->

## Platform

Web, built with the Next.js Pages Router.

## Users

Anyone meeting Christopher Woodyard's work for the first time: curators, researchers, engineers, musicians, collaborators, and press. Each should find something checkable within a minute: a repository, a preprint, a recording, a gallery.

## Product Purpose

Vanta is Christopher Woodyard's portfolio: one practice played on five instruments. It is not a résumé and not the Vers3Dynamics homepage. Vanta is the person; Vers3Dynamics is the open lab where much of the work is built.

The page lets a visitor find the continuity themselves:

1. First look: an unusual person and what he makes (the hero says it plainly).
2. Second: the works, each with its question and its receipts.
3. Third: the intervals, where the same questions turn out to recur across instruments.
4. Fourth: the research atlas, the sources underneath.

## Content Model

The canonical content lives in `data/practice.js` and is checked by `lib/practice.js`. Pages arrange it and never restate it.

- **Channels (five notes):** Writing (C4), Instruments (E4), Worlds (G4), Art (C5), Music (G3). Each has a lede, a list of works, and one real artifact.
- **Works:** title, optional year, optional question (leads), body, optional detail or trace, one to three statuses, evidence links, optional `alsoIn` channels.
- **Statuses** describe what happened, never how good it is: Live, Open source, Published, Preprint, Paper, Exhibited, Recorded, Simulation, Experiment, Prototype.
- **Threads (intervals):** Provenance, Agency, Translation, Resonance. A thread lists works; the channels it spans, and therefore its chord, are derived from those works. Each thread must span at least two channels, and no two threads may sound the same chord.
- **Epigraph:** one sentence of Christopher's own, with its source.
- **Now:** a single hand-picked pointer at a work. It is never generated from commit activity.

Rules:

- Every claim needs a receipt. No receipt, no claim.
- A work lives in one channel. `alsoIn` is used only when the connection is literal and checkable (the same album is the Pine Gap radio and its cover is the painting shown in Art).
- Unfinished work says so (Prototype, Preprint, and the detail line).

## Experience Contract

The page runs in this order:

1. Hero: "captain of my soul" (the name stands in the header), "Five notes. One chord.", a plain line saying what he makes, two explicit paths (Visit the 3D studio, Browse the work), plus Browse with sound. The five playable chimes hang over the whole width, above the plate of sand they draw in. Striking one shows its figure and offers its works. Where the browser can draw them, "Stand among them" opens the room they hang in.
2. A six-stop rail: the hero plus five channels.
   Below it the studio stands across the full width of the page: two stills of the hall, by day and after dark, and one slider that draws the evening across them. Both stills come from the studio's High graphics tier, taken from the same place. Scrolling past brings the evening on; taking hold of the slider stops that and hands the hour to the visitor. The homepage never loads the 3D scene. After it comes the question the practice keeps asking, the Now line, and where the work lives (Vers3Dynamics, R.A.I.N. Observatory, source).
3. The work index links each channel and each piece separately. Explore (Ctrl or Command + K) searches the portfolio, the experiment shelf and public companion pieces in the browser. Work and Experiments narrow the list without losing the query. Companions appear with experiments. Arrow keys move through results, Enter follows the selected link or first result and Escape closes the dialog. The index and shelf work without scripts.
4. Five channel sections. Each opens on its title, set as wide as its string is long, with its figure in the sand. A figure that shows one work stands beside that work; a quote, a gallery or a recording hangs over all of them, with the works in columns below. A work with more than five receipts shows four and folds the rest under "more".
5. Intervals.
6. The research atlas gateway, with the Event Horizon Archive at its door. The archive loads as it comes near.
7. The coda: the collaboration footer (email first, then elsewhere links), where all five notes sound as one chord and the sand opens into the eye, with a line that says what the eye is, closed by a colophon that names the chord.

State:

- One active-channel id drives rail location, channel emphasis, visual resonance, and optional sound. The channel covering most of the reading band wins; the hero, Intervals, and the gateway are rest zones that return the instrument to Standby.
- The footer is the coda. G3, C4, E4, G4 and C5 are one chord, C major, so the headline is kept rather than stated: arriving lights all five channels on the rail with `data-chord`, the console reads `One chord / 5 notes`, and with sound on the five notes sound together. The chord's name is derived from the channel notes (`nameChord`), so retuning a channel can never leave the page naming a chord it no longer plays. Arriving at the coda releases a held thread.
- Pointer and keyboard previews override the scroll channel and restore it on exit.
- Tuning a thread (hover or focus previews, click holds) marks its channels on the rail with `data-chord`, takes over the console readout (thread name and note count), and, with sound on, plays their notes as one chord. A held chord is released by clicking again, by Escape, or when the scroll channel changes.
- The console shows what is sounding (channel and frequency, or thread and note count) only while something is. On narrow screens the rail carries the location and the header keeps the sound toggle within reach.
- The plate draws whatever is sounding: the struck chime, the channel in view, a tuned thread, or all five. Artifacts are never dimmed.

## Sound Contract

- Every reload begins silent.
- No `AudioContext` is created until the visitor selects Browse with sound or the sound control.
- Disabled sound never blocks navigation, evidence, visuals, previews, or thread tuning.
- The sound control reads Sound off, Sound on, or Sound unavailable.
- One note or a chord: voicing comes from `createChordVoicing`. A chord is rolled from its lowest note, and its total level is capped so it is never louder than a note is allowed to be. Every change releases through the same short envelope.
- Switching sound on where nothing is tuned (the hero or a rest zone) would answer with silence, so the instrument sounds its whole chord once (`createStrum`): voiced and capped like any chord, held for half a second, then left to ring out. It is never held; any change of tuning, and Sound off, release it at once. Where a channel or chord is already tuned, that sound is the answer instead.
- The Music channel's recording is a 14-second excerpt of *Green Machine* by Indigo People, written and owned by Christopher. It loads only when asked (`preload="none"`), never autoplays, and silences the channel tone while it plays.

## Runtime Contract

- The home page draws its sand on one fixed WebGL2 canvas (`components/Plate.js`, `lib/plate/`). The layout leaves empty slots for it (`data-plate`), CSS sizes and places them, and the canvas draws into the slot being looked at. It uses no library.
- The plate wakes for an event (a strike, a scroll, a finger, a change of tuning) and sleeps when the sand settles. Only the hero and the coda turn slowly while in view, and not on phones.
- When frames run late the plate gives up resolution and grains, and never asks for them back.
- Reduced motion gets the settled figure in a single frame. Without WebGL2 or scripts the hero shows a still of the sand (`public/plate/hero.webp`).
- The archive renders continuously on desktop with WebGL and normal motion, and in static frames on phones and for reduced motion. A static frame shows the composed picture the drift settles into, not its first frame.
- The archive builds one of two detail tiers; single-frame visitors get the same composition from less geometry.
- Hidden documents pause the plate and the archive.
- The archive pauses outside its viewport.
- Device pixel ratio is capped at 2 on desktop and 1.5 on mobile.
- WebGL construction or render failure switches the affected surface to a composed CSS fallback.
- Artifact images are local, lazy, and declare their dimensions; each stays under 400 KB.

## Visual System

The home page is laid out on the chord it plays. `lib/chordGeometry.js` works everything out from the five frequencies in `data/practice.js`, so retuning a channel lays the page out again.

- **Length.** The notes stand at 3 : 4 : 5 : 6 : 8, so their strings are 1, 3/4, 3/5, 1/2 and 3/8 as long. Titles, pictures and rules take those lengths. A string is the only rule the page draws, and it moves when it is crossed or sounded.
- **Width.** Science Gothic has a width axis, and the same lengths fall on 200, 150, 120, 100 and 75. Each title is set at its string's width and sized from the font's own ink (`lib/typeMetrics.json`), so it begins and ends with the string. In the headline, "notes" sets each letter at the width of one string, and "chord" sets all five at their mean.
- **Figure.** Each note is drawn with as many lobes as its place in the chord, as sand on a ringing plate. It is a drawing made from the physics, not a recording of a plate.
- **The eye.** All five notes together open an eye in the sand: the third eye, open to God. The pineal gland is named for the pine cone, whose scales each sit a golden angle on from the last, so the iris is built the same way (`lib/plate/iris.js`): 610 places, the first 89 left open for the pupil, which makes the iris the pupil times the golden ratio squared. Light comes down into the pupil. It is the hero's figure and the coda's, and nothing else uses it.
- **Proportion.** Uneven columns divide by the golden ratio (1.618 to 1) and space goes up by it (`--space-1` to `--space-5`). Strings, titles and pictures keep the chord's lengths.
- **Colour.** Black ground, white type. Any other colour means a note is sounding: each channel has the enamel of its chime (`lib/enamels.js`), and brass means several notes at once.
- **Voice.** Questions lean ten degrees; statements stand upright. Sentence case throughout, no labels above headings, no cards, no boxes.
- The open experiments are etched plates on a graticule, numbered in series order, with a final line that says how the series loops.
- The hero has the page's one arrival: "One chord." comes into tune, its five letters settling from their own widths to one, while the lamps come up and the sand is poured. It is absent for reduced motion.

The studio, the atlas and the experiments keep the site tokens in `styles/globals.css`: ink `#050806`, surface `#0a110e`, paper `#f2fbf7`, muted `#9dafaa`, signal mint `#89f2c2`, calibration amber `#e7b85e`, with Syne for display and Space Grotesk for text.

The gilt and opal chimes take their proportions from the Higgsfield atelier lamp study, and hang on cords as long as their strings. With WebGPU they are real objects (`lib/bells`): turned and blown shapes on pendulums, lit by their own lamps, a dusk window and each other, with every bounce worked out live. The screen is a window on them, so each hangs exactly over its label and leaning looks round it. On an HDR screen a struck bell burns brighter than white. Everywhere else the five stills in `public/chimes`, drawn by the same engine, swing by the same physics. The [design notes](docs/superpowers/specs/2026-12-24-real-bells-design.md) explain it.

Arrow keys move focus. Enter or Space strikes the focused note. Sound is optional. With sound enabled, Play the chord rolls all five notes from low to high. With scripts off, the same five shapes link to their channels.

The Event Horizon Archive stands beside the gateway to the atlas. Its caption counts what it holds (works on the page and sources in the atlas). Layers:

- A spacetime lattice funnels into the throat.
- A disk of glowing gas on Keplerian orbits, moved by Effekseer, with tracks of one bit per sector written faintly into it. The side coming towards the viewer is brighter and bluer.
- Filaments of infalling information.
- The arch over the hole, the crescent under it and the photon ring. None is drawn separately: each is the same disk, seen along light that bent round the hole.
- A black shadow. While an entry is written the horizon shows its equal-area cells.
- A swappable index model in a containment shell, tethered by a write beam. Selecting one is a write event: a clump of gas falls in and lights the inner edge.

The light paths, the shadow and the shifts are computed for a black hole that does not spin. The gas is an illustration, not a model of a real disk, and the archive never claims otherwise. The [design notes](docs/superpowers/specs/2026-12-28-bent-light-design.md) say which is which.

The stage is a pointer shortcut into the research atlas. The keyboard and assistive-technology path is the explicit "Cross into the atlas" link. Model buttons are real, exposed buttons; no control is nested in another.

Channel titles are single unbreakable words and publish the width of their ink as `--title-em`; the hero headline, two lines, call and answer, publishes `--headline-em`. No headline is clipped at any viewport.

The site mark (`public/icon.svg`) is the archive's horizon in the site tokens; `favicon.ico` and `apple-touch-icon.png` are rasterised from it. It leads the name in the nav and in the atlas header (`components/HorizonMark.js` draws the same geometry inline). Never use another organisation's mark.

## Evidence Set

The receipts are the `evidence` links in `data/practice.js`; the rendered-page test checks that every one appears. The canonical URL is `https://mitpress.vercel.app/` (vers3dynamics.com links to it as the portfolio). Contact is `christopher@vers3dynamics.com`.

No testimonials, press quotes, endorsements, or performance claims are evidenced. Do not fabricate them. Do not attribute an image to Christopher unless its source says he made it.

## Accessibility

- Keep the skip link, visible focus, semantic headings, labelled sections, and `lang="en"`.
- Mouse previews also work with keyboard focus; thread tuning is a native `aria-pressed` button.
- Arrow, Home, and End keys tune between rail stops; every other key stays with the browser.
- Section and work anchors clear the fixed nav and rail through `scroll-margin-top`.
- Reduced motion stops continuous animation. The chimes hang still, and a strike changes only their light.
- The room among the chimes is a modal dialog: Escape or Step back leaves it, focus returns to the button that opened it, and every note in it is a real button.
- `prefers-contrast: more` drops decorative dims, outline-only headings, and muted metadata.
- No horizontal document overflow at 320 px; no clipped headline or control.
- Decorative layers (the plate, the drawn chimes, the glow around a chime) never intercept pointer events.
- On phones the header holds Explore and sound. The name links back to the top.
- The 404 page offers one recovery destination, `/`.

## Research Atlas

The atlas answers a different question from the portfolio: what ideas and sources the work keeps returning to.

- Query, discipline, era, connection filter, sort, selected node, and mobile view live in an addressable URL, normalised against known values; searches are capped at 300 characters.
- Reading lists live under `vanta:reading-list:v1` in local storage, never in URLs or on a server. Storage failures keep in-memory saving and export working.
- Disciplines follow the records that exist: every offered discipline leads at least one record, and every record files under an offered discipline.
- Records credited to Christopher point only at his own deposits (Zenodo, OSF) or repositories. Preprints and manuscripts say in their own summary that they are not peer reviewed.
- `relations` are connections the records state themselves, each with a `basis` sentence; they become the only record-to-record catalog references. Everything else between records is inferred and labelled so.
- `practice` links a record to the work on the home page that it is or describes.
- Inclusion is not verification. The interface never infers verification from a source name or a DOI.
- The inspector is a native modal dialog: inert background, Escape to close, focus restored.
- On desktop the record list scrolls inside its column and the map holds the viewport. At 900 px and below, visitors switch between records and map, and the graph mounts only when the map is requested.

## Studio

`/studio` is the practice as a walkable place. It's a second way in, never a gate: the
home page and the atlas stand alone, and the studio links back to both.

- **Content.** The studio reads `data/practice.js` and the catalog, and states nothing of
  its own. `lib/studio/layout.js` gives every work an object in its own channel's room, and
  hides every thread in a room it spans. The build fails if either is missing. Library
  volumes come from the model, the catalog's records, and `docs/`. Where a text isn't in
  the repository (the poems of Life of a Line), the volume says so.
- **First screen.** Deus sive Natura opens on Chrisw reading at the desk. A frame from
  the room covers the loading interval. Visitors can enter immediately, switch the
  light, take the Guided Tour or return to the portfolio.
- **State.** The page decides; the scene draws. Walking, panels, the computer, and the tour
  are modes. Press M for the room map or V to switch between first person and
  following Chrisw. Escape dismisses the map. Selecting a room returns focus to the
  studio. The text index can reach the works directly.
- **Sound.** The site's contract applies unchanged. A room's note sounds once on entry,
  from its pendant. The chimes sound the coda, and a found thread sounds its chord. All of
  it is voiced by `createChordVoicing`/`createStrum`. Two framed light displays beside
  the Archive trace the five notes even in silence. The synthesizer's total level never
  exceeds a chord's. Visual reaction is computed from what is played, never from audio
  output.
- **Honesty.** Simulations are labelled as such. The Pine Gap projection is a still frame
  and says so. The launcher offers only works whose status includes Live, through their own
  evidence links. The terminal is a fixed command table over a virtual tree, with no eval
  or network.
- **Runtime.** There are three tiers (High, Balanced, Light) with pixel-ratio caps no
  higher than the site's. A frame governor only ever steps down. Rendering pauses while
  the tab is hidden or the desktop or map covers the room. Reduced motion draws on demand, and a
  WebGL failure or lost context falls back to the text index.
- **Accessibility.** A server-rendered index lists every room, object, work, and receipt,
  and is the whole studio without WebGL. It appears whenever anything inside it takes
  focus. Panels move focus to their heading, and every control is a native button or input.

## Deployment

The site is a static export (`output: "export"`): `next build` writes `out/` (including `studio.html`, whose catalog and notes are read at build time by `getStaticProps`), which Vercel and static hosts (dappling.network) serve. Nothing may require a server: no API routes, `getServerSideProps`, rewrites, or image optimisation. Hosts build on Node 22.

Every page names its canonical address and unfolds into a share card (its own title and description over `og-vanta.jpg`). The open experiments take their title, description and shelf line from `data/experiments.js`, and `public/sitemap.xml` lists every page. A page is either a core page (`/`, `/studio`, `/research`) or on that shelf; the tests refuse one that is neither, or missing from the sitemap.

The shelf is also a series, read in its listed order. Every experiment opens with the same bar (`ExperimentNav`: back to the shelf, its place as `04 / 08`, Studio and the atlas) and closes with the same hand-off (`ExperimentNext`: the next plate's title and shelf line, then all the plates with the current one marked). The last plate begins again at the first. Both read their place from `seriesAt`, so reordering the shelf renumbers every page; no page carries a number or a navigation bar of its own. The frame uses plain links so each experiment still begins silent, and it sits in the site tokens whatever palette the plate uses in between.

The Gallery also opens [Autopoiesis](docs/autopoiesis.md) from its painted head. The collection shares two SuperCollider reels between studies. Images stay in the browser and a saved score can be read from its visible ink alone.

## Maintenance

```bash
npm test
npm run build
npm run build:research-graph   # after editing catalog records by hand
```

The test suite includes production policy tests, model-integrity tests, and rendered HTTP integration tests. Browser checks are described in `docs/research-workbench.md`.
