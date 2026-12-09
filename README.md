# Vanta

**An interactive studio, research atlas, and portfolio by Christopher Woodyard.**

Start in the [studio](https://mitpress.vercel.app/studio) and play, or open the [research atlas](https://mitpress.vercel.app/research) and follow the questions behind the work. The [portfolio](https://mitpress.vercel.app/) brings the instruments, simulations, paintings, and poems together.

I make music as [Indigo People](https://chriswoodyard.bandcamp.com/) and run [Vers3Dynamics](https://vers3dynamics.com/), an independent, open-source research lab. I keep coming back to sound, perception, and the ways an instrument can help us notice something we missed.

You can also [play the Listening Room](https://vanta-studio-resonance.ciao-chris.chatgpt.site/studio/), a prototype of Vanta’s hands-on instrument studio.

If something catches your interest, I'd love to hear about it. You can find me on [GitHub](https://github.com/topherchris420) or [send me a note](mailto:christopher@vers3dynamics.com).

*Five notes. One chord.*

## What Sound Leaves Behind

Five notes open a paper lab. Sound arranges grains into a pattern, a simulated fruit fly turns from a looming shadow, and Dynamic Resonance Rooting asks which signal moved first. A canary gets the last two notes. I get the last line, on a writer’s proof for HumanTouch.

<a href="https://mitpress.vercel.app/films/what-sound-leaves-behind.mp4"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="public/films/what-sound-leaves-behind.jpg">
  <img src="public/films/what-sound-leaves-behind.gif" alt="Watch What Sound Leaves Behind. Christopher plays a paper piano beneath a postcard of Pordenone." width="600">
</picture></a>

[Watch the 30-second Vers3Dynamics film](https://mitpress.vercel.app/films/what-sound-leaves-behind.mp4) · [Download the MP4](https://github.com/topherchris420/vanta/raw/refs/heads/main/public/films/what-sound-leaves-behind.mp4)

## From the lab bench

The [recent work shelf](https://mitpress.vercel.app/#lab-dispatch) links directly to the projects. [Read the December 8 DRR whitened correlation study](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/docs/whitened-rooting.md), [read the corrected Coherence Depth manuscript](https://github.com/topherchris420/lop-nur-twin/tree/1cebca3315c9d1c57c62e509c4154e56e8cd3a40/docs/manuscripts/coherence-depth), [play Christopher’s San Fierro story](https://geotwn.vercel.app/?chapter=san-fierro&story=full), [explore ECHO’s evidence gallery](https://rainlabteam.vercel.app/life), or [try HumanTouch](https://huggingface.co/spaces/ciaochris/HumanTouch).

## Research and instruments

**Dynamic Resonance Rooting** measures persistent rhythms and tests which signal leads. Try the Long memory preset to compare lagged and whitened correlation on the same signals. The guided CSV experiment lets you find a three-sample delay between two synthetic sensors, check an independent noise channel, then analyze your own recording in your browser. [Long memory lab](https://dynamic-resonance-rooting.vercel.app/?rhythm=0&statistic=whitened#lab) · [Guided private CSV experiment](https://dynamic-resonance-rooting.vercel.app/assets/web-demo/csv-lab.html#first-experiment)

In preregistered study DRR-WR-001, whitened correlation recovered the planted two-sample delay in 200 of 200 simulated trials with strong memory (AR coefficient 0.95). Default lagged correlation recovered it in 39. At the weakest coupling tested, the advantage was inconclusive. [Study and limitations](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/docs/whitened-rooting.md)

On a hydraulic test rig, adding DRR features raised valve-classification macro-F1 from 0.7974 to 0.8972 across 497 held-out cycles. In a retrospective comparison on the same rig’s stable cycles, selected spectral features scored 0.9892 and resonance depth alone scored 0.9713. On the separate BTC/ETH holdout, DRR reduced ridge regression’s mean squared forecast error by about 0.08%, below the registered 1% target. [Hydraulic holdout](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/experiments/hydraulic_holdout/REPORT.md) · [Stable-cycle controls](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/experiments/hydraulic_depth_controls/README.md) · [Financial holdout](https://github.com/topherchris420/dynamic-resonance-rooting/blob/983f30b6d7bf1ca70a286ca83bcb868fef29e074/results/expected/financial_holdout/report.md)

**The Music of the Primes** ([open the instrument](https://mitpress.vercel.app/riemann)): hear the oscillatory terms of Riemann’s explicit formula and compare a finite reconstruction against the prime-power staircase. The November 2026 proof announcement motivates the experiment; it is not a validation of the proof.

**The Geometry of Computation** ([open the instrument](https://mitpress.vercel.app/nine-fourths)): edit integer matrices, compare exact classical and Strassen work counts, and listen to the resulting matrix. The nine-fourths exponent is a theoretical reference, not a browser algorithm.

The studio invites you to **explore, influence, and discover**: enter a room, try an instrument, observe what changes, then follow the source of the work. Sound begins only when you choose it, and the non-3D index remains a complete route through the practice. [Experience design](docs/EXPERIENCE_DESIGN.md).

---

Curious how the site works? The [project guide](docs/PROJECT_GUIDE.md) has the setup instructions, interactive studio details, research provenance notes, and code map.
