import { useEffect, useRef, useState } from "react";
import score from "../../lib/autopoiesis/consonants";
import picture from "../../lib/autopoiesis/impasto";
import strips from "../../lib/autopoiesis/strips.json";
import proof from "../../lib/autopoiesis/impression.json";
import { download, usePlayer } from "./player";
import { StudyName, Transport, SaveTake } from "./shared";
import EyeFilm from "./EyeFilm";
import styles from "../../styles/Autopoiesis.module.css";

export default function Consonants({ assets, loan, screening }) {
  const paper = useRef(null);
  const withheld = useRef([]);
  const cut = useRef(0);
  const loop = useRef(true);
  const paint = useRef(null);
  const frame = useRef(proof);
  const [gap, setGap] = useState(0);
  const [section, setSection] = useState(0);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState(false);
  const visible = useRef(proof);

  function draw(view) {
    visible.current = view;
    paint.current?.(view, cut.current - (view.hand || 0));
  }

  const player = usePlayer({
    sources: { Mouth: assets.Mouth },
    count: score.bars,
    seconds: score.bar / score.SR,
    make(voices) {
      withheld.current = [];
      const render = score.instrument(voices, strips, loan?.gaps);
      return (i) => {
        const chunk = render(i, cut.current, loop.current);
        withheld.current.push(...chunk.withheld);
        chunk.frame.hand = cut.current;
        return chunk;
      };
    },
    onFrame(chunk, i) {
      frame.current = chunk.frame;
      setSection(score.act(i));
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) draw(chunk.frame);
    },
    onEnd(chunk) { draw(chunk.frame); },
  });

  useEffect(() => {
    try {
      paint.current = picture.press(paper.current);
      draw(proof);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    if (player.state === "paused") draw(frame.current);
  }, [player.state]);

  const pause = player.pause;
  useEffect(() => {
    if (screening) pause();
  }, [screening, pause]);

  function adjust(value) {
    cut.current = value / 100;
    setGap(value);
    draw(visible.current);
  }

  function pointer(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    adjust(Math.round(x * 200 - 100));
  }

  function reset() {
    player.stop();
    withheld.current = [];
    frame.current = proof;
    cut.current = 0;
    loop.current = true;
    setSection(0);
    setGap(0);
    setConnected(true);
    draw(proof);
  }

  // The scheduler can already see into the next phrase. Let the listener
  // take back only attacks that have actually passed in the displayed time.
  const caught = withheld.current.filter((note) => note.time < player.time);
  const canReturn = player.state === "paused" || player.state === "done";
  function giveBack() {
    loan.receive(paper.current, caught);
    location.hash = "ix";
  }

  // Keep the paper, slider and any ink caught for IX while the film is open.
  const instrument = (
    <section className={styles.work} aria-label="Borrowed Consonants" style={screening ? { display: "none" } : undefined}>
      <div className={styles.image}>
        <canvas
          ref={paper}
          className={styles.head}
          width="1400" height="1600"
          role="img"
          aria-label="A sweep of cobalt hair surrounds a blank profile crossed at eye level by a ragged band of red paint."
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointer(e);
          }}
          onPointerMove={(e) => {
            if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) pointer(e);
          }}
        />
      </div>
      <article className={styles.controls}>
        <StudyName number="VIII">Borrowed<br /><em>Consonants</em></StudyName>
        <p className={styles.intro}>{loan
          ? "Your gaps catch the first instant of a sound. Drag the red band to change which strikes fall through."
          : "A voice lends the first instant of a note to another. Drag across the red band to pull them apart."}</p>
        <Transport player={player} name={player.state === "done" ? "End of study" : score.names[section]} reset={reset}>
          <span>0{section + 1} / 08</span>
        </Transport>
        <div className={styles.adjust}>
          <div className={styles.spread}>
            <label htmlFor="distance">Distance between voices</label>
            <span>{gap === 0 ? "Scored" : Math.abs(gap) + (gap < 0 ? " closer" : " apart")}</span>
          </div>
          <input type="range" id="distance" min="-100" max="100" value={gap}
            onChange={(e) => adjust(Number(e.target.value))} />
          <label className={styles.check}>
            <input type="checkbox" checked={connected} onChange={(e) => {
              loop.current = e.target.checked;
              setConnected(e.target.checked);
            }} />
            Return sound to paper
          </label>
        </div>
        <div className={styles.files}>
          {!error && <button type="button" onClick={() => paper.current.toBlob((blob) => {
            if (blob) download(blob, "Borrowed-Consonants.png");
          })}>Save print ↓</button>}
          <SaveTake player={player} title="Borrowed Consonants" />
          {assets.eye && <a href="#viii-film">Watch film ↗</a>}
        </div>
        {loan && (
          <div className={styles.loan}>
            <p>{caught.length} {caught.length === 1 ? "attack caught" : "attacks caught"} in {loan.gaps.filter(Boolean).length} {loan.gaps.filter(Boolean).length === 1 ? "gap" : "gaps"}.</p>
            {!error && canReturn && caught.length > 0
              ? <button type="button" onClick={giveBack}>Carry this ink back to IX →</button>
              : <p>Pause after a strike falls through. Take its color and a scrap of this print back to the waiting card.</p>}
            <a href="#ix">Return with the gaps intact</a>
          </div>
        )}
        {error && <p role="status">Canvas is unavailable. You can still play the score.</p>}
        <details className={styles.details}>
          <summary>How to listen</summary>
          <p>Pull the voices apart at 0:29. Put them back together at 0:35. At 0:55 the strikes from the earlier phrases return on the other side of the room.</p>
          <p>Each phrase lasts 2½ seconds. With the return on, sharp sounds help choose the next of fifteen measured strips of Christopher’s portrait. Its width changes the timing of the next strike.</p>
          <p>This print is a still. Try opening it in <a href="#ix">After You</a> to hear a different reading of its colors.</p>
        </details>
      </article>
    </section>
  );
  return <>{instrument}{screening && <EyeFilm />}</>;
}
