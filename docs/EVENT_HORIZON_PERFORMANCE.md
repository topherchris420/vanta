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

## Reproducing the comparison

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
BASELINE="$tools_dir/before.jsonl" node "$bench" > "$tools_dir/after.jsonl"
```

Set `CHROMIUM_PATH` to use an existing binary. Optional scene arguments are `gas home noise flare studio light`. Set `CAPTURE` to an existing directory for PNG previews. The optional `BASELINE` check compares the browser, device, sample count and raw RGBA hashes, including light at zero alpha. Identical hashes on sampled frames cannot establish parity on all hardware or every camera path.

## Measurements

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
