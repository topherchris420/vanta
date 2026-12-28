# Vanta visual edition

This is an independent reconstruction from the design record, not the original unpushed Codex checkout. It starts from the public atelier release, so Chrisw, the room, and the original listening artwork remain unchanged.

- The opening foregrounds the Event Horizon Archive and keeps the studio and portfolio as direct links. On compact screens, with reduced motion, or without WebGL, each archive model uses a still from the archive renderer. So does a machine that cannot keep the live one moving. No canvas is needed to see the chosen model.
- The six-stop rail derives its labels, destinations and five pitch traces from the existing channel configuration. Sound remains opt-in.
- Each experiment shelf entry has a decorative line drawing tied to the interaction. The original experiment text, order and paths still come from the shelf data.
- The atlas star chart is a bounded projection of the current catalog results. It centers the selected node and prioritizes its neighbors, without adding relationships. The full records and existing 3D view are still available.
- The refreshed share image is a capture of the archive renderer with typographic labels, not a representation of physical measurements.

Run `npm test` and `npm run build`. Serve the static export with clean URLs and run `node scripts/visualEditionChecks.cjs <url>` with Playwright available. Set `CHROMIUM_PATH` for a system browser or `CAPTURE_DIR` to save screenshots. The optional `scripts/captureVisualEdition.cjs` regenerates the four stills and the sharing card, gas included, using external development-only Playwright and esbuild. No browser or rendering library has been added to the app dependencies.
