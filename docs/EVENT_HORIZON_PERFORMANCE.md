# Event Horizon Archive profiling, December 29, 2026

[PR #146](https://github.com/topherchris420/vanta/pull/146) introduced the bent-light renderer. Its historical software estimate of about 23 to 210 ms per frame compared different renderers. The measurements here compare two versions of the **same** bent-light scene at fixed resolution. The older setup was not specified well enough to reproduce those absolute times.

## What changed

- Each ray still takes fourth-order Runge–Kutta–Nyström steps of the same size, with the same angular limit. The shader adapts how many steps it takes before considering light from the disk. In the ray plane the height is proportional to `a cos(phi) + b sin(phi)`. Its zeros are separated by π unless the entire ray lies in the plane. Each configured step is shorter than π, so two nonzero heights of the same sign exclude a crossing. Zero at an endpoint, capture, escape and the step limit all return to the outer loop. Grazing rays still visit each incoming interval where the original thickness sampler can contribute.
- Inside the disk, the inward quadratic estimate of angle increases with inverse radius. Over less than π, same-sign endpoint heights bound the minimum absolute normalized height. If both exceed the maximum cutoff `2.6 × (0.010 / 1.41 + 0.012)` plus a 0.001 margin, none of the 14 samples can contribute. All uncertain intervals retain the original sampling.
- The photon ring retains all four ordered subpixel samples and the first depth. A single loop shares the eye direction and distance. Each disk sample reuses the same orbital rate for the turbulence and the age of the gas texture.
- Effekseer still warms up for 1,500 simulation frames. The first draw happens in `develop()`, after the archive clock settles. A texture remains valid until a positive simulation step or a flare. The normal and flare redraw intervals, anisotropy, mipmaps and HDR resolution are unchanged. A failed draw restores render state and falls back to the procedural disk.
- The renderer still starts silently. Mobile and reduced-motion home views use stills. The home frame governor, camera drift, keyboard controls and studio depth path are unchanged.

## Why keep the angular step?

The CPU check in `tests/blackHole.test.js` launches rays 0.2%, 0.5%, 1%, 5% and 10% outside the shadow angle at radii 3, 6, 11.2 and 40. A finer 0.001-radian integration serves as a numerical reference. The largest absolute difference in swept angle was 0.0001932 radians at full detail and 0.001278 on Light. Doubling the step raised these to 0.003385 and 0.01996 radians respectively. This checks numerical convergence near the ring. The existing analytic shadow, deflection, orbit, impact and shift tests remain separate.

## Reproducing the first comparison (#151)

Use a clean checkout with dependencies installed. As with the still capture tool, install esbuild and Playwright separately. Use the same Chromium executable and keep other workloads idle. Run the new script from each checkout, including the baseline checkout, using its absolute path. It resolves the renderer from the working directory.

```sh
npm ci
bench="$PWD/scripts/benchmarkArchive.cjs"
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" esbuild@0.28.2 playwright@1.62.1
export NODE_PATH="$tools_dir/node_modules"
"$tools_dir/node_modules/.bin/playwright" install chromium
git worktree add --detach "$tools_dir/before" d194144a74acfc43fbe19ad6640813fc5202151c
(cd "$tools_dir/before" && npm ci && node "$bench" > "$tools_dir/before.jsonl")
git worktree add --detach "$tools_dir/first" 94edaf2bab7d88e1cf2dcd5505ae427a976ce936
(cd "$tools_dir/first" && npm ci && BASELINE="$tools_dir/before.jsonl" node "$bench" > "$tools_dir/after.jsonl")
```

Set `CHROMIUM_PATH` to use an existing binary. Default scenes are `gas home noise flare studio light away`. Set `CAPTURE` to save PNG previews and raw RGBA8 readbacks. The optional `BASELINE` check compares the browser, device, sample count and raw RGBA hashes, including light at zero alpha. Identical hashes on sampled frames cannot establish parity on all hardware or every camera path.

## Measurements for #151

Chromium 158.0.8127.0, ANGLE Vulkan SwiftShader (software), 640 × 480 drawing buffer, pixel ratio 1. Each measurement has four warmups and 16 samples, with a one-pixel readback to synchronize each sample. Times include synchronization overhead. The clock advances 1/60 s per composed frame regardless of wall time. The camera, seed, resolution, gas size, exposure and timeline match between revisions. The archive runs outside the page without adaptive resolution. Neither the complete studio nor a physical GPU was measured.

The isolated pass renders just the hole into the drawing buffer with the camera and gas texture held still. The composed pass includes the lattice, infall, index, gas cadence and, at home, HDR exposure and scatter. The flare starts advancing in the composed pass. The studio fixture exercises the embedded depth shader almost edge-on at (0, 0.08, 10). Light uses (0, 2, 10) with 40 steps per turn and 512² gas. Other scenes use 62 steps and 1024² gas where present.

All values below are milliseconds. The baseline is `d194144`. I repeated the gas and home baselines after an exploratory run overlapped them. For the final version I also repeated gas, home and flare separately from the site browser checks. The table uses these separate runs. Software timings vary with host load.

| Scene | Hole median before | Hole median after | Composed median before | Composed median after | Composed mean before | Composed mean after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 556.1 | 65.7 | 657.5 | 127.9 | 684.8 | 156.1 |
| Procedural disk | 592.9 | 59.9 | 690.2 | 121.6 | 778.3 | 124.2 |
| Infall flare | 566.6 | 68.1 | 773.5 | 217.8 | 783.4 | 223.4 |
| Edge-on studio | 1898.6 | 648.1 | 1895.7 | 671.8 | 1934.0 | 698.0 |
| Light | 522.8 | 77.7 | 513.1 | 80.9 | 557.3 | 91.8 |

All five isolated frames and all five final composed frames matched their baseline RGBA hashes exactly. These samples were taken at the end of each pass. The change keeps the same scene resolution and total number of gas samples available where needed.

## Gas and remaining cost

Simulation alone took 0.061 ms before and 0.063 ms after per tick, averaged across 120 updates. With a forced redraw on each tick, median cost was 246.8 ms before and 176.5 ms after. Individual redraws varied substantially across runs. The change avoids redundant draws and leaves the particle and mipmap work of a fresh draw intact. The one-off `loadAndWarm` includes a draw only in the baseline, so it cannot be compared as time to first picture.

The slowest of the 16 optimized home samples took 344.8 ms. Gas redraws and views along the disk remain costly. The existing resolution and still-image fallback continue to matter on slow devices. Physical GPU performance remains unmeasured.

## Follow-up to #151, gas and grazing rays

Simulation-only ticks are cheap. Forcing a fresh Effekseer draw is expensive. In a diagnostic run, suppressing particle draws cut the cost much more than suppressing mipmap generation. Both are necessary for a visible disk. The renderer now does the following.

- It builds the first mipmap chain after Effekseer fills the target. Three used to build a second, unused chain for the empty allocation.
- In the studio it checks the same world-space bounding sphere as Three against the camera frustum when a draw is due. It keeps updating Effekseer while the disk is outside. Any missed redraw stays pending until the first visible frame, even if a flare has ended. A partial view still counts. Ultra and callers without a single camera keep the original behavior.
- At grazing angles the shader advances to the next contributing sample before entering the shading code. The radius decreases through the 14 samples, so once it reaches the zero of the inner edge fade, no later sample in that interval can add light. The two finest noise terms only skip evaluation when their weights are exactly zero. There is no new opacity threshold. The orbit solver, steps per turn, depth rule and four ring samples are unchanged.
- On SwiftShader with float rendering, blending and linear filtering, the 1024² HDR gas field uses RGBA32F. This adds about 10.7 MiB per mipmapped target, from 10.7 to 21.3 MiB before driver overhead. The renderer name is checked locally at allocation. Hardware, unknown backends, Light and 2048² exports retain RGBA16F. Neither path changes particle count, seed, cadence, anisotropy or texture dimensions.

Moving the height bound into the radial solver was also tested. That variant helped at grazing angles but its paired run cost about 16% more on the procedural scene and 14% more on Light. The final shader keeps the original height test outside the radial solver.

### Matched runs

Use the same tools and the `first` checkout above (`94edaf2`). `PAIR_WITH` builds the renderer from each checkout, opens independent pages in one browser and alternates the order at every sample. Each draw completes before the next starts. The handoff is outside the timed section. The optional `sweep` captures seven additional views through both sides of the disk, the exact plane and a close approach during a flare. It records no timings.

```sh
scenes="gas studio home noise flare light away sweep"
PAIR_WITH="$tools_dir/first" CAPTURE="$tools_dir/pair" node "$bench" $scenes > "$tools_dir/pair.jsonl"
grep '"revision":"before"' "$tools_dir/pair.jsonl" > "$tools_dir/reference.jsonl"
HALF_GAS=1 BASELINE="$tools_dir/reference.jsonl" node "$bench" $scenes
```

`HALF_GAS=1` simulates missing float blending to check the unchanged texture format with strict hashes. To compare different precisions, use the saved raw bytes. The PNG previews alone lose some additive light at zero alpha.

```sh
python3 - "$tools_dir/pair" <<'PYTHON'
from pathlib import Path
import sys
root = Path(sys.argv[1])
for path in sorted((root / "before").glob("*.rgba")):
    a, b = path.read_bytes(), (root / "after" / path.name).read_bytes()
    assert len(a) == len(b) == 640 * 480 * 4
    error = [abs(x - y) for x, y in zip(a, b)]
    print(path.name, "max", max(error), "mean", sum(error) / len(error))
PYTHON
```

### Follow-up measurements

Chromium 158.0.8127.0 on ANGLE Vulkan SwiftShader, 640 × 480, four warmups, 16 synchronized samples per revision, with the same fixed scenes and timeline as above. The studio numbers cover the embedded archive on its own. No physical GPU, complete room or adaptive resolution was measured. Times are in milliseconds.

| Scene | Hole median before | Hole median after | Composed median before | Composed median after | Composed mean before | Composed mean after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Edge-on studio | 636.5 | 470.2 | 686.8 | 458.3 | 714.5 | 480.1 |
| Home | 68.6 | 63.9 | 139.9 | 130.6 | 170.6 | 155.7 |
| Procedural disk | 62.3 | 59.0 | 129.3 | 129.1 | 137.3 | 131.7 |
| Light | 82.2 | 78.2 | 83.4 | 85.3 | 100.8 | 97.8 |
| Infall flare | 68.9 | 64.2 | 238.3 | 195.3 | 239.0 | 205.0 |

- The median composed edge-on time fell 33.3%. The isolated hole uses a frozen gas field, so this pass includes texture sampling but no particle draws.
- A forced Effekseer tick and redraw went from 191.1 to 124.5 ms at the median (34.9% less), and from 206.8 to 126.8 ms on average. Simulation alone averaged 0.073 and 0.063 ms per tick over 120 updates.
- The first draw built two mipmap chains before and one after. The separate load and warmup went from 532.0 to 356.6 ms, and the first draw from 336.4 to 265.4 ms. These are single observations. In an earlier pair, loading and warming went from 496.5 to 604.1 ms. There is no reliable startup speed claim.
- Looking away during the flare eliminated ten redraws over 20 ticks including warmups. The mipmap counts were 11 and 0 including the empty chain, then one each on return. Hidden update and develop time, including readback, averaged 97.5 ms before and 0.7 ms after. This excludes drawing the room.

Light had a slightly higher composed median (+2.3%) and a lower mean. The procedural disk was nearly flat. Separate sequential runs gave conflicting results for gas redraws (193.2 to 302.2 ms in one), which prompted alternating the order to reduce sensitivity to host load. In both paired runs the new redraw was faster in all 16 pairs. These measurements include readback costs and do not predict display frame rate.

The 18 raw images include five isolated and five composed frames, the return from offscreen and seven sweep positions. With the higher precision gas field, 99.939% of RGBA8 channel values were identical and the rest changed by one level. The mean absolute change was 0.00061 on a 0–255 scale. This comparison covers sampled frames on this backend. It cannot prove identical output for every camera, display or driver.
