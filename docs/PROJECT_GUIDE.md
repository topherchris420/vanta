# Vanta · Project guide

This is the detailed guide for the interactive portfolio, studio, research atlas, and development workflow. For a shorter introduction to Christopher and the work, visit the [main README](../README.md).

---

<img src="../public/icon.svg" width="72" height="72" alt="The Vanta mark: a black disc in a mint ring, with an amber disk lensed over it and passing in front">

# Vanta

**Five notes. One chord.**

The portfolio of Christopher Woodyard: poems and physics, open research instruments, simulated worlds, paintings, and songs as Indigo People. Much of it is built at [Vers3Dynamics](https://vers3dynamics.com/), his open lab. Vanta is the person; the lab is where the work gets made.

[**Enter Vanta →**](https://mitpress.vercel.app/) · [**Walk into the studio →**](https://mitpress.vercel.app/studio) · [**Open the research atlas →**](https://mitpress.vercel.app/research) · [**Listen to Indigo People →**](https://chriswoodyard.bandcamp.com/) · [Contact](mailto:christopher@vers3dynamics.com)

## Enter through a work

There is no correct order to visit a life. Pick a doorway, then follow the thread that connects it to another.

| Begin with… | Follow it to… |
| --- | --- |
| **A sound** | [Indigo People](https://chriswoodyard.bandcamp.com/): songs and recordings, some of which play inside the [Pine Gap world](https://github.com/topherchris420/satellite-vision-scape) |
| **An instrument** | [CIRCLE](https://github.com/topherchris420/circle): simulated biosignal traces, bounded decisions, and a still-unbuilt device |
| **A question** | [The research atlas](https://mitpress.vercel.app/research): papers, code and source-linked relationships with unreviewed claims clearly distinguished |
| **A world** | [Lop Nur Twin and R.A.I.N. Lab](https://github.com/topherchris420/lop-nur-twin): documented geography, a simulated city and bounded research |

<table>
  <tr>
    <td width="50%"><img src="../public/work/impasto-head.webp" alt="An impasto portrait painting featured in Christopher Woodyard's portfolio" width="100%"></td>
    <td width="50%"><img src="../public/work/green-machine-cover.webp" alt="Green Machine album-cover painting, also shown in the Vanta portfolio" width="100%"></td>
  </tr>
</table>

*Two real works, not generated interface mockups. The profile is an instrument for moving between media, not a catalog of fabricated achievements.*

**Vanta is the person. Vers3Dynamics is the open research lab.** Where a work lives in both, the distinction matters: a studio experience can be complete as art while an experiment still needs independent validation.

### A mathematical question worth testing

**Does shared mathematical vocabulary cause unsupported provenance links in the research atlas?** The [proposed study](MATH_RESEARCH.md) names assumptions, an existing baseline and a negative control. Candidate mathematics can be explored through [R.A.I.N.'s shared reference scout](https://github.com/topherchris420/lop-nur-twin/blob/main/docs/MATH_PORTFOLIO.md). **No additional mathematical capability has been demonstrated here yet.**

## The instrument

Five channels, five notes: **Writing** (C4), **Instruments** (E4), **Worlds** (G4), **Art** (C5), **Music** (G3). Each carries a few works. Every work leads with the question it asks, says what actually happened to it (Live, Open source, Preprint, Prototype, Recorded…), and links to the thing itself. Each channel shows one real artifact in its own medium: a claim from the location papers, the CIRCLE polygraph, a frame of an agent on the Pine Gap coffee run, an impasto painting with the *Green Machine* cover painting and a cymatics still, and fourteen seconds of *Green Machine*.

Scroll or use the arrow keys to tune a channel. Its frequency, visual state, and optional Web Audio tone move together. **Intervals** name the questions that keep recurring across channels (provenance, agency, translation, resonance). Tune one and its channels light together on the rail, and, with sound on, sound as a chord.

The page ends on a **coda**. G3, C4, E4, G4 and C5 are one chord, C major, so the headline is arithmetic rather than metaphor: at the footer all five channels light together and, with sound on, sound at once. The chord's name is derived from the channel notes, so the colophon can never name a chord the page does not play.

The page is laid out on the chord it plays. The five notes stand at 3 : 4 : 5 : 6 : 8, and those numbers set the length of every string, title and picture, the width of the letters, and the figure each note draws in the sand behind the page. Strike a chime to see one.

The five chimes hang on real pendulums. In a browser with WebGPU, Vanta draws them itself: glass, gilt and lamplight worked out from physics, with every bounce of light found live. Strike one, or take hold of it and let go. **Stand among them** steps through the page into the room where they hang. The [design notes](superpowers/specs/2026-12-24-real-bells-design.md) say how it works and what has not been measured yet.

When all five sound, the sand leaves its waves and opens an eye: 521 scales, each a golden angle on from the last, as on the pine cone the pineal gland is named for. Light comes down into the pupil.

At the door to the research atlas stands the Event Horizon Archive, a Three.js black hole holding the practice on one surface. Cross it to go in.

Every visit starts silent. Sound needs an explicit action, and the page is complete without it. Switching it on where nothing is tuned answers with the whole chord, once, so silence is never mistaken for a broken control. Reduced motion, mobile, hidden tabs, and unavailable WebGL each have their own rendering path.

## The studio

`/studio` is the same practice as a place you can walk around. There's a Library, a
Workbench, a Simulation Room, a Gallery and a Recording Studio, one room per channel, with
the Event Horizon Archive in an instrument of its own and a computer you can sit at. Every
object is a work from `data/practice.js` and links to its receipts.

- **Instruments that work.** A signal generator drives the bench oscilloscope, a resonance
  plate sorts sand onto its nodal lines, and a two-octave synthesizer has the five channel
  notes marked. Each is labelled as a simulation where it is one.
- **The computer.** It has a sandboxed terminal (`help`, `ls`, `cd`, `open`, `projects`,
  `research`…), a projects browser, a reader, the research atlas itself, the music player,
  the artwork viewer, a file explorer, and Resolve, a tuning game for the chord.
- **The chord, built into the rooms.** Each room's lamp hangs one wavelength of its note,
  and the five chimes in the Hall sound G3 · C4 · E4 · G4 · C5. Each thread is hidden in a
  room it spans.
- **Same contracts.** Every visit starts silent. Reduced motion, phones, three graphics
  tiers, and a full text index cover visitors without WebGL or the 3D.

See [the studio notes](studio.md).

## The research atlas

`/research` is the layer underneath: the papers, repositories, and records the work keeps returning to. It is a local catalog with weighted search, typo tolerance, and an interactive connection map.

- **Addressable sessions.** Query, discipline, era, connection filter, sort, view, and selected record live in the URL.
- **Private reading lists.** Saved in the browser, excluded from shared URLs, exportable as JSON.
- **Stated vs. inferred.** When records say they build on each other, the edge carries the sentence that says so. Every other record-to-record link is inferred from shared terms and labelled that way.
- **Back to the work.** Records that are, or describe, a portfolio work link to it on the home page.
- **Mobile and fallback views.** Records and map switch on small screens; reduced-motion and no-WebGL visitors get keyboard-accessible indexed nodes.

### What the catalog establishes

Christopher's own preprints are self-deposited on Zenodo or OSF and are **not peer reviewed**; each record says so. The catalog was audited in September 2026 and every record traced to its source (see [the diagnosis](coherence-diagnosis.md)). That audit checked existence and attribution, not the claims inside any paper. **Inclusion is not verification.** Check the original before citing.

Legacy internal names (`verifiedOnly`, `Source Verified`, edge `verified`) are kept for data compatibility. The interface does not present them as verification.

## Run locally

Use Node.js 22 (minimum 20.9) and npm.

```sh
git clone https://github.com/topherchris420/vanta.git
cd vanta
npm ci
npm run dev
```

Production:

```sh
npm run build   # static export to out/
npm start       # serves out/ locally
```

Every page is static, and `next.config.js` sets `output: "export"`, so `next build` writes the whole site to `out/`. Vercel builds it as usual. For a static host such as dappling.network, use:

- Build command: `npx next build` (not `next build && next export`; Next.js 15 removed `next export`)
- Output directory: `out`
- Node: 22 (Node 16 and 18 are end-of-life)

## Quality checks

```sh
npm test
npm run build
```

The Node test suite covers the practice model (every claim has a receipt, statuses are factual, threads span channels, artifacts exist and stay light), catalog provenance, search, graph extraction, URL round trips, reading-list persistence, audio voicing and render policies, and rendered HTTP contracts for home, research, and 404. `scripts/browserChecks.js` drives a real browser through sound, tuning, and keyboard checks; see [the workbench notes](research-workbench.md). `scripts/studioBrowserChecks.js` does the same for `/studio`, including its no-WebGL, reduced-motion, and phone paths; see [the studio notes](studio.md). `scripts/bellsBrowserChecks.js` checks the home page's chimes, starting with whether their light adds up.

## Code map

| Area | Entry point |
| --- | --- |
| Channels, works, threads, now | `data/practice.js` |
| Practice integrity rules | `lib/practice.js` |
| Home page | `pages/index.js`, `lib/chordGeometry.js` |
| Plate of sand | `components/Plate.js`, `lib/plate/` |
| Hanging chimes | `components/ChimeStage.js`, `lib/bells/` |
| Channel, artifact, intervals | `components/ProjectChannel.js`, `components/ChannelArtifact.js`, `components/Intervals.js` |
| Signal state, rail, console, chord voicing | `lib/signalExperience.js` |
| Audio lifecycle | `hooks/useSignalAudio.js` |
| Event Horizon Archive | `components/DisplayPedestal.js`, `lib/eventHorizonArchive.js` |
| Its bent light and its gas | `lib/blackHole/`, `public/effekseer/`, `scripts/effekseer/` |
| Research interface | `pages/research/index.js` |
| URL and reading-list contracts | `lib/research/workbench.js` |
| Search and graph extraction | `lib/research/searchEngine.js`, `lib/research/graphEngine.js` |
| Bundled catalog | `data/research/curatedKnowledge.json` |
| Studio page and its state | `pages/studio.js` |
| Studio floor plan, walking, tiers, instruments, library, terminal | `lib/studio/` |
| Studio scene (three.js) | `lib/studio/scene/` |
| Studio interface | `components/studio/`, `hooks/useStudioAudio.js` |
| Design and behaviour contracts | `PRODUCT.md` |
| Seventy-Two, and the Goetia and Liber florum data | `pages/seventy-two.js`, `lib/studio/seventyTwo.js`, `data/goetia/`, `data/liberFlorum/`, [goetia.md](goetia.md) |
| Open experiments shelf, page titles and share cards | `data/experiments.js`, `components/ExperimentHead.js`, `components/ShareTags.js` |
| Open experiments series frame (bar and hand-off) | `components/ExperimentFrame.js`, `styles/ExperimentFrame.module.css` |

## Updating the work

- Add or change a work in `data/practice.js`. It needs at least one evidence link and one to three statuses; `npm test` refuses anything else.
- Change `now` by hand when attention moves.
- Artifacts live in `public/work/`. Use real material only, and only images whose source says Christopher made them.
- A new experiment page gets an entry in `data/experiments.js` (its shelf line and a description short enough for a search result), renders `<ExperimentHead href="/its-path" />`, opens with `<ExperimentNav href="/its-path" />` and closes with `<ExperimentNext href="/its-path" />`, and gets a line in `public/sitemap.xml`. Its place in the series is its place in the list. `npm test` refuses a page that is missing from either list or from the frame.

## Catalog maintenance

```sh
npm run sync:research          # fetch new arXiv/OpenAlex records
npm run ingest:neuro2          # refresh the Neuro2 mirror record's date
npm run build:research-graph   # rebuild the stored graph after hand edits
```

These are explicit maintenance commands, not background requests from a visitor's browser. Review metadata and source URLs before committing their output.

Built with Next.js, React, Three.js, react-force-graph-3d, the Web Audio API, and [Effekseer](https://github.com/effekseer/Effekseer) (MIT, licence in `public/effekseer/`). The *Green Machine* recording excerpt is by Christopher Woodyard (Indigo People). Neither the recording nor its cover art is covered by any software licence in this repository.
