# The Fifth String

## Between Two Ears · a screening that can be played

[Watch or read the film](https://mitpress.vercel.app/autopoiesis#x-film). This is a camera performance of Study X, rendered in Higgsfield. The hanging instrument is a computer simulation. Its five faces carry four hundred strips of paper. The two channels together bend a strip. The difference between them controls the duration of its turn. The red thread follows the vertical centre of the recovered ink. At 1:08 the shutters open wide enough to see two previous pages facing one another.

**Stop at 1:09.** Choose **Read to 1:09**. When the instrument comes back, the fourth print ends in the middle of a word. Choose **Draw a part**. Continue the line across the empty space, then listen. The performance begins on page I. You can also read the whole film without playing it. Returning without a reading preserves a paused take.

The 720p exhibition copy and the 1080p master carry identical AAC audio packets, as does the 3.8 MB audio-only copy. The reader downloads that smaller copy when asked, decodes both channels at 48 kHz and projects their difference onto the same two phases as the WAV reader. It uses no reference picture. In one measurement against the public WAV, the mean absolute difference across the 64,000 ink values before clipping was 0.022 on a scale of 0 to 1. Individual values departed by much more. The errors are a new impression. They belong to this particular encoding. The stricter WAV reader still expects an untouched stereo take.

The [camera and paper](../scripts/autopoiesis/screening/film.cpp), [performance](../scripts/autopoiesis/screening/play.cjs), [caption score](../public/autopoiesis/between-two-ears.vtt) and [soundtrack reader](../lib/autopoiesis/soundtrack.js) are editable. The master was rendered on Linux in the Higgsfield media environment. To re-stage it locally, use a little-endian machine with Python 3, Pillow with WebP, Node 22, a C++17 compiler named g++ and FFmpeg with libx264, WebP and AAC. The first command needs only Python, Pillow and Node. Give each render a new destination. The last command replaces the screening files in your working copy and checks audio packet identity. Append `--check` for verification only.

```sh
python scripts/autopoiesis/screening/render.py --proof --dest proof
python scripts/autopoiesis/screening/render.py --jobs 2 --dest cinema
node scripts/autopoiesis/screening/edition.cjs "cinema/Between Two Ears.mp4"
```

For the single-file edition, keep the master named `Between Two Ears.mp4` next to the HTML for moving pictures. The audio and all five readings are embedded. If the movie is missing, you can still play the soundtrack and read the prints.

Autopoiesis · Study X · Vers3Dynamics · 20 December 2026

[Play on Vanta](https://mitpress.vercel.app/autopoiesis#x) · [Earlier studies](autopoiesis.md)

In the [fourth page of *language*](https://www.instagram.com/ciao_chris/p/CDtfRzehv4X/), Christopher Woodyard imagines a cello with an invisible fifth string. In the next poem, an idea escapes through “your ear”. When it appears again in [*Life of a Line*](https://www.instagram.com/ciao_chris/p/CLV3JGvhlh_/), it goes through “my ear”. Between those two uses of a pronoun there is room for a second player.

## A score for two people who may never meet

1. Choose **Draw a part**. Draw a route through the [walker’s](https://www.instagram.com/ciao_chris/p/CglfvE8uL4R/) two hands. It can run either way. Each horizontal position remembers the last height you leave there. Empty space lets the score play as written. Try another page. Each little pluck you hear is a rehearsal.
2. **Listen** reads all five pages from the beginning. Pull the thread live to displace the planned line. Choose **Release** to hand the phrase back. On the focused print use the arrows, Shift for large steps, Home to release and Space to play or pause.
3. At 1:08 let go of the controls. With **Four strings** selected, hear the last note decay. With **Fifth alone**, hear the thread continue across the break. That button puts the difference in both ears so one loudspeaker will do. All three listening positions save the same stereo performance.
4. After at least one second of music, pause and choose **Save WAV to share**. You can also save at the end. Send the original stereo WAV as a file, not as a voice message or converted audio, to a second listener. A print or the instrument link by itself cannot stand in for this recording.
5. Have them choose **Open WAV or picture** in a fresh copy of the instrument. A partial take opens at its last recovered page. Have them choose **Draw a part**, then listen, pause, and send you the new WAV.

The whole performance takes 100 seconds. A fragment keeps complete quarter seconds, leaves a blank edge on its last page and supplies first impressions for the untouched pages. A listener working alone can use the five returns immediately. Reset restores the first edition. Switching studies keeps an imported score in the tab. Reloading clears it. Save anything you want to keep before opening a file.

Use a local JPEG, PNG or WebP to replace one page. The browser fits it to a square with a paper border and reads two ink strengths. Files stay in the tab. A shared WAV can reveal a coarse version of the picture. A print saved as a PNG is a visual record. If you open it as a new painting the instrument measures its colours afresh.

## The five readings

| Time | First impression | Four seconds of attacks | A direction for the players |
| --- | --- | --- | --- |
| 0:00 | Two left feet | Eye of the Beholder, 0:25 | Let a scrape borrow the articulation of a high pluck. |
| 0:20 | A stair for the ear | Quadratic Equation, 0:34 | Turn a falling figure round before it reaches the ground. |
| 0:40 | The hinge | scene 3, 0:12 | Bring two bowed pitches close enough to beat. The [pattern between two faces](https://www.instagram.com/ciao_chris/p/B-srQiNhAMe/) becomes the bow. |
| 1:00 | Pronouns | T E N E T, 0:32 | Break the motor. Let a sound continue between the [two halves of the image](https://www.instagram.com/ciao_chris/p/CFHiNPGhoZz/). |
| 1:20 | An open hand | Jan Vermeer, 1:00 | Let the walking figure pass above the opening register. Leave the scrape behind. |

The five sources come from [Indigo People](https://chriswoodyard.bandcamp.com/). The R.A.I.N. Lab Team performed on *y not*, recorded by Woodyard. The music here uses 62 measured times and relative accents. No album audio is included. Each four-second pattern runs forward, backward, forward, backward, forward. Those events articulate the fifth string, and selected events enter the centre parts. The written score has its own syncopations, durations, interruptions and register changes.

To repeat the measurements, run [onsets.py](../scripts/autopoiesis/onsets.py) with Python, NumPy and SciPy on a full source WAV and the start time in seconds, for example `python scripts/autopoiesis/onsets.py recording.wav 25`. It finds positive spectral changes after a mono fold and resampling to 11,025 Hz. The peak threshold is relative to the whole track. The centre of a 2,048-frame window is estimated at 90 ms. Onsets are approximate and strengths are relative to each excerpt. Re-encoding or trimming a recording can change the result.

## What the recording carries

[The first block](../scripts/autopoiesis/blocks.js) cuts five independent drawings. [The second](../lib/autopoiesis/woodcut.js) measures each in 80 columns of 80 two-ink cells. [The hand](../lib/autopoiesis/byHand.js) creases the current column. [The players](../lib/autopoiesis/stringScore.js) read density, height, edges and colour, then play into a resonant body. The measured level and rate of change of that signal move the next cut. Part of the previous page, read back from stereo, reappears in reverse order with its top and bottom and its two inks exchanged.

[The fifth string](../lib/autopoiesis/difference.js) uses mid/side stereo. Left is M + S, right is M − S. M contains the shared players and their percussion. S contains the ink, a melody and tiny paired imitations of M. Each 250 ms column includes a 200 ms measuring interval. Each row has a distinct frequency between 90 and 1,780 Hz at an integer multiple of 10 Hz. The two ink amounts multiply a cosine and a sine with a known phase offset. Both repeat after 100 ms. The melody and the two imitations reverse sign after 100 ms. Adding the halves during projection cancels those sounds. The brush can be heard as well as read.

The live return is measured from the rendered channels before playback. The reader uses the actual samples of a saved file. A complete file is 19,200,044 bytes, a 44-byte header followed by signed 16-bit stereo PCM at 48 kHz. There is no picture attachment, sidecar or lookup key. Keep that exact format. Mono makes the picture disappear, and resampling, clipping, lossy compression or even moving the start may destroy the reading. The checks reject obvious damage, but cannot authenticate a recording. The small round-trip errors, missing type and loss of grain are visible in the editions.

## Working copies

The web build uses the checked-in prints and [Rosin reel](../public/autopoiesis/Rosin.wav). No WebGL, server synth, microphone, account or special audio driver is needed to play Study X.

```sh
npm ci
node --test tests/study-x.test.js
npm test
npm run build
```

Edit the ten sounds in [Rosin.scd](../scripts/autopoiesis/Rosin.scd). The studio used SuperCollider 3.14.1 in non-realtime mode. Render in a working copy. The packing command replaces only the named reel. Reprinting replaces the five WebPs and can differ across browsers and font installations.

```sh
sclang -D scripts/autopoiesis/Rosin.scd batch
node scripts/autopoiesis/pack.cjs Rosin
node scripts/autopoiesis/impressions.cjs
node scripts/autopoiesis/standalone.cjs "Study X.html" x
```

Only the last two commands need optional studio tools. Put Playwright 1.56.1 and esbuild 0.25.12 on NODE_PATH. For the press, point CHROME to the Chrome executable or install Playwright Chromium. The standalone edition includes VIII and IX. On the web the [collection entrance](https://mitpress.vercel.app/autopoiesis) still opens IX for existing printed cards.

## Residency record

An early difference track held a tone too steadily. The picture came back, yet the fifth part had little reason to be heard by itself. Giving it the measured attacks and a stuttering imitation of the other strings made it possible to follow a second player through the rest. The other surprise was how quickly fine letters disappeared when played. The lines of verse can also be read under the instrument. Losing their legibility in the return is part of the work.

Christopher Woodyard supplied the direction, poetry, visual practice, recordings and Vanta. Earlier SkyDive notes provided context. Codex developed the new verse, five digital prints, SuperCollider voices, score, browser instrument, tests and this interpretation. The player supplies the line. The references are points of departure, and the interpretation remains open to correction by the artist.
