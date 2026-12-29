<div align="center">

# Vanta

**A studio you can play.**

Vanta is Christopher Woodyard’s interactive portfolio. Writing, instruments, simulated worlds, art, and music each have a room in the studio and a note in the chord.

[**Enter the studio · Make a playable print**](https://mitpress.vercel.app/studio). Choose **Play the Chord Press** on the opening screen.

[Portfolio](https://mitpress.vercel.app/) · [Research atlas](https://mitpress.vercel.app/research)

[Explore the rooms](#inside-the-studio) · [Research and instruments](#research-and-instruments) · [Run locally](#run-locally)

<a href="https://mitpress.vercel.app/studio">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/studio/atelier-night.webp">
    <img src="public/studio/opening.webp" width="100%" alt="Enter the studio Hall, where five enamel shapes hang above a desk between two glowing wave drawings.">
  </picture>
</a>

<sub>Inside the studio Hall, by day or after dark.</sub>

</div>

## The Last Light

*Come for the art. Stay for the light.*

[![Watch The Last Light. The sun and moon hang over the lake as the studio windows turn blue.](public/films/the-last-light.webp)](https://mitpress.vercel.app/#the-last-light)

Follow Chrisw past the desk, through the Gallery and up to the lake windows as afternoon turns to night.

[**Watch The Last Light**](https://mitpress.vercel.app/#the-last-light) · [Step inside Vanta.](https://mitpress.vercel.app/studio) · [Open the MP4 from GitHub](public/films/the-last-light.mp4?raw=true)

## A picture that keeps a sound

[![Watch A Picture That Keeps a Sound: a Vanta chord print hangs beside the title Save the Print.](public/films/a-picture-that-keeps-a-sound.webp)](https://mitpress.vercel.app/films/a-picture-that-keeps-a-sound.mp4)

Two notes become a print. Change one, then reopen the original PNG and hear the first chord return. In the demonstration, a second PNG with identical pixels cannot reopen the chord because its note record is missing.

[**Watch the 31-second film with sound**](https://mitpress.vercel.app/films/a-picture-that-keeps-a-sound.mp4) · [Open the MP4 from GitHub](public/films/a-picture-that-keeps-a-sound.mp4?raw=true)

**Try it yourself.** Open the studio and choose **Play the Chord Press** on the opening screen. You can also find it in the **Index** under **The Hall**. Pick two notes, save the print, then use **Reopen an edition** on the original PNG. You can make and reopen a print in the text studio, with sound off.

<sub>A Vers3Dynamics film from <a href="https://github.com/topherchris420/topherchris420/blob/main/docs/atlas.md">Projects Beyond Art</a>, inspired by the demonstration films of Bell Labs and the work of Experiments in Art and Technology.</sub>

## What a Note Becomes

[![Watch What a Note Becomes: a gold ripple on black beside the words “Pick a note in Vanta. See where it takes you.”](public/films/what-a-note-becomes.webp)](public/films/Vanta-What-a-Note-Becomes-Captioned.mp4?raw=true)

A single chime unfurls into a pattern, then folds back into the instrument. A 14-second visual interpretation of Vanta’s chimes, with an original synthesized score.

[**Watch with sound**](public/films/Vanta-What-a-Note-Becomes-Captioned.mp4?raw=true) · [Pick a note in Vanta](https://mitpress.vercel.app/)

## Inside the studio

**Meet Chrisw.** Choose **Artist portrait** on the opening screen. Watch the light change across his glasses from [daylight](docs/screenshots/studio/chrisw-atelier.webp) to [after dark](docs/screenshots/studio/chrisw-night.webp). Press <kbd>Esc</kbd> or choose **Back to the Hall** to return to the room.

**Shape a sculpture.** Choose **Map → The Gallery**. Pull the red band out of the portrait or turn the copper rings. The folded print holds the open experiments, including three Autopoiesis scores and their films. Choose **Play here** to stay in the studio.

[![Sculptures beside the original paintings in the Gallery](docs/screenshots/studio/gallery-sculptures.webp)](https://mitpress.vercel.app/studio)

**Discover the collector's cabinet.** In **Index → The Library**, choose **Open the collector’s cabinet**. A small symbolic folio opens a catalogue of Christopher's real [Pokémon collection on Courtyard](https://courtyard.io/user/vers3dynamics/collection), with a dated snapshot of grades and estimated fair market values. Original card images remain on Courtyard, which opens in a separate tab. Vanta does not connect to a wallet or provide live prices or trading.

**Take a seat.** Open **Map → Window seat** to sit beside the lake. Choose **After dark** to see the moon between the peaks. Press <kbd>Esc</kbd> or tap **Stand up** when you're ready to walk again.

**Try one note.** In the Hall, press <kbd>3</kbd> or tap **E4**. Watch the Workbench’s note travel across the monitor and trace a shape on the floor. The studio starts silent. Turn on **Sound** and play it again. You can also explore every room through the text index.

<details>
<summary><strong>Controls and lighting</strong></summary>

**Walk in first person.** Use WASD or the arrow keys and drag to look. Press <kbd>L</kbd> for free mouse look, <kbd>Esc</kbd> to release the mouse and <kbd>M</kbd> for the map. On a phone, walk with the thumb pad and drag to turn.

**Try the lighting.** Press <kbd>G</kbd> as you walk to compare direct lighting with global illumination. In the Library, switch on the reading lamp and look at the wall beside it. Open **Help → Diffuse lighting** and switch between **Global illumination** and **Direct only**. On supported browsers, **Balanced** and **High** also meter the scene in HDR. The [lighting notes](docs/studio.md#light-transport) explain how Vanta’s path tracer computes the bounce and how the browser relights the room.

**Turn on Ultra.** In a browser with WebGPU, choose **Turn on Ultra lighting** on the opening screen. Vanta's own renderer then traces the light live: bounced light for every pixel, reflections with the real pictures in them, and a path-traced long exposure that develops while you stand still. The [Ultra notes](docs/studio.md#ultra-live-light-on-webgpu) explain each step.

**Take a photograph.** Press <kbd>C</kbd> while walking. Choose a lens, frame the picture and save it as a PNG. On Ultra you can open the aperture and click what should be sharp. Expand **Camera study** to opt into embedding settings in the PNG, then reopen a local PNG and explicitly apply its saved settings. This restores lens, aperture, focus and exposure compensation, not viewpoint, scene state, lighting, or an exact render. Open aperture requires Ultra; the default PNG is unchanged. [Camera study and HDR camera notes](docs/studio.md#hdr-camera).

</details>

## What does sound look like?

I make music as [Indigo People](https://chriswoodyard.bandcamp.com/) and run [Vers3Dynamics](https://vers3dynamics.com/), an independent, open-source research lab. I keep coming back to sound, perception, and the ways an instrument can help us notice something we missed.

<p align="center">
  <a href="https://huggingface.co/spaces/ciaochris/vers3dynamics-cymatics"><img src="public/work/cymatics-circular-bloom.webp" width="44%" alt="Cymatics at 432 Hz. Copper-colored particles form concentric rings crossed by radial lines."></a>
  <a href="https://mitpress.vercel.app/#signal-music"><img src="public/work/green-machine-cover.webp" width="44%" alt="Green Machine cover painting. Red and teal brushstrokes sweep across a field of bright green."></a>
</p>

On the left, a 432 Hz tone arranges simulated particles into a circular bloom. Hum a note in **[Cymatics](https://huggingface.co/spaces/ciaochris/vers3dynamics-cymatics)** to see your own pattern. On the right is the cover of **[Green Machine](https://mitpress.vercel.app/#signal-music)**. The same album plays on the car radio in [Pine Gap](https://mitpress.vercel.app/#work-pine-gap).

## Research and instruments

### Which sensor moved first?

**Dynamic Resonance Rooting (DRR)** measures persistent rhythms and tests which signal leads. In the [Long memory lab](https://dynamic-resonance-rooting.vercel.app/?rhythm=0&statistic=whitened#lab), compare the default lagged correlation with whitened correlation. Both see the same simulated traces, but whitening filters out the part of a signal that its own past predicts.

In the preregistered study [DRR-WR-001](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/docs/whitened-rooting.md), one simulated sensor followed another by **two samples**. The table shows how often each method recovered that exact delay with strong memory (AR coefficient 0.95) and coupling 0.3.

| Correlation | Exact matches | Rate |
| --- | ---: | ---: |
| Lagged | 39 of 200 | 19.5% |
| Whitened | 200 of 200 | 100% |

At the weakest coupling tested, the advantage was inconclusive.

[Try the guided CSV experiment](https://dynamic-resonance-rooting.vercel.app/assets/web-demo/csv-lab.html#first-experiment) to find a **three-sample delay** between two synthetic sensors, check an independent noise channel, then analyze your own recording privately in your browser.

<details>
<summary><strong>How did DRR perform on hydraulic and financial data?</strong></summary>

- **[Hydraulic holdout](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/experiments/hydraulic_holdout/REPORT.md)** — Adding DRR features raised valve-classification macro-F1 from 0.7974 to 0.8972 across 497 held-out cycles.
- **[Stable-cycle controls](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/experiments/hydraulic_depth_controls/README.md)** — In a retrospective comparison on the same rig’s stable cycles, selected spectral features scored 0.9892 and resonance depth alone scored 0.9713.
- **[BTC/ETH holdout](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/results/expected/financial_holdout/report.md)** — Adding DRR reduced ridge regression’s mean squared forecast error by about 0.08%, below the registered 1% target.

</details>

### Two ways to hear the math

**[The Music of the Primes](https://mitpress.vercel.app/riemann)** lets you hear the oscillatory terms of Riemann’s explicit formula. Compare a finite reconstruction with the prime-power staircase. The November 2026 proof announcement inspired the experiment. The instrument does not verify the proof.

**[The Geometry of Computation](https://mitpress.vercel.app/nine-fourths)** lets you edit integer matrices, compare exact operation counts for classical and Strassen multiplication, and listen to the resulting matrix. The browser uses the nine-fourths exponent only as a theoretical reference.

## What Sound Leaves Behind

<a href="https://mitpress.vercel.app/films/what-sound-leaves-behind.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="public/films/what-sound-leaves-behind.jpg">
    <img src="public/films/what-sound-leaves-behind.gif" alt="Watch What Sound Leaves Behind. Christopher plays a paper piano beneath a postcard of Pordenone." width="600">
  </picture>
</a>

Five notes open a paper lab. Sound arranges grains into a pattern, a simulated fruit fly turns from a looming shadow, and Dynamic Resonance Rooting asks which signal moved first. A canary gets the last two notes. I get the last line, on a writer’s proof for HumanTouch.

[**Watch the 30-second Vers3Dynamics film**](https://mitpress.vercel.app/films/what-sound-leaves-behind.mp4) · [Download the MP4](https://github.com/topherchris420/vanta/raw/refs/heads/main/public/films/what-sound-leaves-behind.mp4)

## From the lab bench

- **Read** the corrected [Coherence Depth manuscript](https://github.com/topherchris420/lop-nur-twin/tree/1cebca3315c9d1c57c62e509c4154e56e8cd3a40/docs/manuscripts/coherence-depth) on what repeated smoothing preserves in a signal.
- **Play** [Christopher’s San Fierro story](https://geotwn.vercel.app/?chapter=san-fierro&story=full) or visit the [Listening Room](https://vanta-studio-resonance.ciao-chris.chatgpt.site/studio/), a prototype of Vanta’s instrument studio.
- **Explore** [ECHO’s evidence gallery](https://rainlabteam.vercel.app/life), try [HumanTouch](https://huggingface.co/spaces/ciaochris/HumanTouch), or browse the [recent work shelf](https://mitpress.vercel.app/#lab-dispatch).

## Run locally

Use Node.js 22 and npm.

```sh
git clone https://github.com/topherchris420/vanta.git
cd vanta
npm ci
npm run dev
```

Open the [studio](http://localhost:3000/studio) or [portfolio](http://localhost:3000). The [project guide](docs/PROJECT_GUIDE.md) covers the static build, code map, and research sources. The [studio notes](docs/studio.md) and [experience design](docs/EXPERIENCE_DESIGN.md) explain how the rooms and instruments work. On browsers with WebGPU, the studio's Ultra graphics tier is drawn by Obscura, the project's own engine, with light in physical units and bounced light computed live.

---

If something catches your interest, I’d love to hear about it. Find me on [GitHub](https://github.com/topherchris420) or [send me a note](mailto:christopher@vers3dynamics.com).
