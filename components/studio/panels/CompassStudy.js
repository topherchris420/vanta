import { useState } from "react";
import compassModel from "../../../lib/studio/compassStudy";
import listeningNote from "../../../lib/studio/listeningNote";
import styles from "../../../styles/Studio.module.css";
import { ExternalLink } from "../Prose";

const { compassStudy, MAX_TURNS } = compassModel;
const xy = ({ x, y }) => [60 + 40 * x, 60 + 40 * y];
const ink = (point) => xy(point).map((value) => value.toFixed(3)).join(",");
const NOTES = [
  {
    title: "Measure",
    body: "The compass is never opened wider. Its radius becomes a chord, and six equal steps bring the point home. Draw the figure, then check the last gap.",
  },
  {
    title: "Sound",
    body: "Halve a string to double its frequency. Divide the lengths in a two-to-three ratio and you hear a fifth. The plate on the bench gives a different answer: boundaries decide which patterns a tone can sustain.",
  },
  {
    title: "Observe",
    body: "The figure holds when the marks can be retraced. Listening asks more: keep the observation, then find a second explanation for it. In DRR, two signals can seem to lead one another because both answer to something you haven’t measured.",
  },
];

function LooseLeaf({ onPlate }) {
  const [decoded, setDecoded] = useState(false);
  const { LISTENING_LINES, LISTENING_INITIALS } = listeningNote;
  return (
    <details className={styles.looseLeaf}>
      <summary>Unfold a loose leaf</summary>
      <p className={styles.eyebrow}>An undated note</p>
      <ol className={styles.listeningLines} aria-label="Six lines of the note" data-decoded={decoded}>
        {LISTENING_LINES.map((line) => (
          <li key={line}><span>{line[0]}</span>{line.slice(1)}</li>
        ))}
      </ol>
      <p className={styles.marginClue}>In pencil: six beginnings.</p>
      <div className={styles.buttonRow}>
        <button type="button" aria-expanded={decoded} aria-controls="loose-leaf-reading" onClick={() => setDecoded((value) => !value)}>
          {decoded ? "Fold the clue back" : "Read the margin"}
        </button>
      </div>
      <div id="loose-leaf-reading" hidden={!decoded}>
        <p className={styles.marginClue}>
          {LISTENING_INITIALS.join(" · ")} spells <strong>{LISTENING_INITIALS.join("")}</strong>.
          The first letter of each line points to the resonance plate.
        </p>
        <div className={styles.buttonRow}>
          <button type="button" onClick={onPlate}>Follow the note to the plate</button>
        </div>
      </div>
    </details>
  );
}

export default function CompassStudy({ actions, state }) {
  const [turns, setTurns] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [note, setNote] = useState(0);
  const { vertices, activePoint, closed } = compassStudy(turns);
  const [tipX, tipY] = xy(activePoint);
  const marks = vertices.map(ink).join(" ");
  const finalPoints = closed ? `${marks} ${ink(vertices[0])}` : marks;
  return (
    <div className={styles.instrument}>
      <p className={styles.panelLede}>Walk a fixed compass opening around the circle. No ruler needed.</p>
      <figure className={`${styles.studyFigure} ${styles.compassPaper}`}>
        <svg viewBox="0 0 120 120" role="img" aria-labelledby="compass-figure-title">
          <title id="compass-figure-title">Euclidean compass construction, {turns} of {MAX_TURNS} steps</title>
          <defs>
            <pattern id="compass-grid" width="6" height="6" patternUnits="userSpaceOnUse">
              <path className={styles.compassGrid} d="M6 0H0V6" />
            </pattern>
          </defs>
          <path fill="url(#compass-grid)" d="M0 0H120V120H0Z" />
          <circle cx="60" cy="60" r="40" className={styles.compassCircle} />
          <path d={`M60 60 L${tipX} ${tipY}`} className={styles.compassRadius} />
          <polyline points={finalPoints} className={styles.compassLines} />
          {vertices.map((point, index) => {
            const [x, y] = xy(point);
            return <circle key={index} cx={x} cy={y} r="1.6" className={styles.compassPoint} />;
          })}
          <circle cx={tipX} cy={tipY} r="2.7" className={styles.compassTip} />
        </svg>
        <figcaption>Radius = chord · 60° per step</figcaption>
      </figure>
      <div className={styles.readout} aria-live="polite">
        {closed ? "Six steps. The last mark meets the first." : `${turns} of ${MAX_TURNS} steps`}
      </div>
      <div className={styles.buttonRow}>
        <button type="button" onClick={() => setTurns((n) => Math.max(0, n - 1))} disabled={!turns}>Back one step</button>
        <button type="button" className={styles.primarySmall} onClick={() => setTurns((n) => Math.min(MAX_TURNS, n + 1))} aria-disabled={closed}>Step the compass</button>
        <button type="button" onClick={() => setTurns(0)} disabled={!turns}>Start again</button>
      </div>
      {(closed || revealed) && (
        <details className={styles.blotter} onToggle={(event) => {
          if (event.currentTarget.open) setRevealed(true);
        }}>
          <summary>Lift the blotter</summary>
          <p className={styles.eyebrow}>Three leaves · bench notebook</p>
          <p className={styles.manuscriptNote}>A figure is a question you can check twice.</p>
          <div className={styles.segmented} role="group" aria-label="Notebook leaves">
            {NOTES.map((entry, index) => (
              <button type="button" key={entry.title} aria-pressed={note === index} onClick={() => setNote(index)}>{entry.title}</button>
            ))}
          </div>
          <p className={styles.manuscriptNote}>{NOTES[note].body}</p>
          <div className={styles.buttonRow}>
            {note === 1 && <><button type="button" onClick={() => actions.find("chladni")}>Try the plate</button><a href="/monochord">Play the Monochord</a></>}
            {note === 2 && <ExternalLink href="https://github.com/topherchris420/dynamic-resonance-rooting/blob/main/docs/competing-hypotheses.md">Read the DRR experiment</ExternalLink>}
          </div>
          <label className={styles.toggle}>
            <input type="checkbox" checked={state.roomTone} disabled={!state.soundEnabled} onChange={(event) => actions.setRoomTone(event.target.checked)} />
            Room tone
            {!state.soundEnabled && <span className={styles.hint}>Switch sound on first.</span>}
          </label>
          <LooseLeaf onPlate={() => actions.find("chladni")} />
        </details>
      )}
      <p className={styles.footnote}><ExternalLink href="https://www.claymath.org/library/historical/euclid/book04.html">Euclid, Elements IV.15</ExternalLink></p>
    </div>
  );
}
