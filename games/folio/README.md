# Studio recording

A first-person historical fiction built with Godot 4.8 stable, its Compatibility renderer and original Blender 5.2 scenery. Open `game/project.godot` and run the main scene. The hull is an approximation of the Olympic-class liner. The playable route follows the port Boat Deck. Scenes aboard the ship, costumed characters, effects and the sound mix run locally.

## Build

The website ships the static export from `public/studio/folio/`. An ordinary site build needs only the existing Node.js dependencies. It does not start Godot. The terminal mounts a same-origin iframe on demand. Browsers with hardware WebGPU get the `/boat-deck` edition, drawn by the site's own engine (`lib/titanic`, `lib/obscura`); this export opens in every other browser and wherever that engine cannot start (`lib/studio/recording.js`). The shipped Web preset is single-threaded and uses WebGL 2.

For a new export, install the matching official Godot export templates, then run these commands at the repository root. Set `GODOT` to the absolute path of the editor if it is not on your PATH.

```sh
node games/folio/export.mjs --check
node games/folio/export.mjs
npm test
npm run build
```

The first command imports the assets and drives both gameplay suites. The second repeats those checks before replacing the browser build. Inspect the new build in the studio. Check keyboard focus, audio, pause and exit. The Windows ARM64 and x64 presets are optional and use a sidecar data pack.

## Project map

- `main.gd` controls the crossing, input, shots, clock, interaction, local preferences and postlude.
- `world.gd` instances the animated ensemble, places the boat stations and fittings, and moves the sea relative to the ship.
- `geo/olympic.glb` contains the original liner set. `geo/deck.json` provides the matching lamps, obstacle bounds, station names and material colors.
- `courier.gd` holds the letter in camera space. `passage.gd` draws route cues and handles the optional untimed guide.
- `survey.gd` sets the model on an even keel for twelve exterior views. From the logbook, choose **Explore the ship**. Drag to orbit, scroll to zoom and use the left or right arrow to move between views. Press R to reset or Esc to leave.
- `lamplight.gd` projects live skeleton poses from the two closest lamps on the player’s stretch of deck. Performance mode keeps the static shadows.
- `hud.gd` draws the menus, captions, note and controls. `soundscape.gd` mixes the music, dialogue and positional effects.
- `shell.html` controls loading, recovery, focus and the three messages for ready, returned and closed (`/boat-deck` sends the same ones). The desktop verifies both origin and frame.
- `probes/` contains simulated input and timing checks. Do not put test drivers inside the game resource tree.

The score uses Lowell Mason’s public-domain BETHANY in a new arrangement. Accounts of the last music [differ](https://hymnsocietygbi.org.uk/1974/02/treasure-no-39-the-titanic-hymn/). The letter draws on [a Scottish family record](https://www.scotlandspeople.gov.uk/article/scots-titanic). The main references for the ship were the [British inquiry](https://www.titanicinquiry.org/BOTInq/BOTReport/botRepAccomo.php) and the [boat plan](https://commons.wikimedia.org/wiki/File:Titanic_Boat_Deck_plan_with_lifeboats.png). Original scene art, effects and dialogue use Higgsfield. Engine, font and instrument credits accompany the [browser export](../../public/studio/folio/NOTICES.txt).
