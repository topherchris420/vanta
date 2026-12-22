# Laid out on the chord

Status: built on the owner's open brief ("the best beautiful user experience you can get running in a browser... from first principles. Be creative."). For review in the pull request.

Date: 2026-12-22

## What was wrong

The home page said it was an instrument and behaved like a list. It sat under two stacked toolbars. The same thirteen works were listed five times. Every channel used one template and one colour. The one idea that belongs to nobody else, *Five notes. One chord.*, was a slogan with nothing on the page to prove it.

## First principles

The five notes stand at 3 : 4 : 5 : 6 : 8 (E4 is fourteen cents sharp of its whole number, because the piano is). Three things follow, and they are the design.

1. **Length.** A string is as long as one over its frequency: 1, 3/4, 3/5, 1/2, 3/8. Titles, pictures and rules take the length of their own string, so each channel has a different layout and none of them is arbitrary.
2. **Width.** Science Gothic has a width axis from 50 to 200. The same lengths fall on 200, 150, 120, 100 and 75. "notes" and "chord" each have five letters: the first is set with every letter at its own string's width, the second with all five in unison. Both measure 3.863 em.
3. **Figure.** A wave with n lobes turning at n times a common rate holds still against the others. In tune, five waves turn as one rigid figure. A plate of sand takes that figure, and re-forms for any note or thread.

`lib/chordGeometry.js` derives all three from `data/practice.js`. Retune a channel and the page is laid out again.

## The page

| Section | Layout | Plate |
| --- | --- | --- |
| Hero | Five chimes hang at their string lengths over the sand. Headline and actions below. | Seen from the front of the stage, turning |
| Studio | The room, edge to edge. Scrolling draws the evening; the slider still does. | Off |
| Practice | The question, then who is asking. | Off |
| Index | Five real strings, right-aligned. The short strings leave a stair, and the heading and the plate stand in it. | In the stair |
| Channels | A title as wide as its string, then a picture as wide as its string | One figure for each note |
| Intervals | Four questions beside a figure that holds still | Sticky |
| Bench, experiments, atlas | Quiet lists. The Event Horizon Archive moves here, beside the atlas it opens. | Off |
| Coda | The hero's plate seen from above, whole for the first time | Turning |

## Rules

- Black is the ground because the site is called Vanta. Colour means a note is sounding and nothing else. The five colours come from the enamel of the chimes. Brass means more than one note.
- One typeface, tuned. No label above a heading, no boxes round content, no rule that is not a string.
- One arrival: the lamps come up, five waves slide into tune, and the letters of "chord" fall into unison.
- One navigation bar. The rail becomes five strings at the edge of a wide screen and a thumb-height keyboard at the foot of a phone.
- The plate sleeps when the sand is still, when its slots are off screen and when the tab is hidden. It steps its own quality down and never up.
- Reduced motion gets the settled figure in a single frame. Without WebGL2 or scripts there is a still, and every link works.

## Kept

All content, receipts, anchors, search, the sound contract, thread tuning, the text-first server render, and keyboard behaviour.

## Removed from the home page

The background field (the plate replaces it), the drawn cursor (a real one is faster), the scan line, the floating "back to top" button (the rail's first stop does that) and the second sticky bar.

## What it costs

- The page is longer: 18 screens on a 1440 x 900 desktop where it was 15, and 30 on a phone where it was 26. The openings of the five channels are most of the difference. The index, the rail and search all go straight to a piece.
- The first load is lighter: 667 KB where it was 1,239 KB on a desktop, with half the script.
- The plate has only been run on a software renderer. How it holds up on real graphics hardware still has to be seen.

## Not in scope

The studio, the atlas and the experiments keep their own look.
