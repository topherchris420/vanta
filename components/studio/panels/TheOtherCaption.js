import { useEffect, useRef, useState } from "react";
import styles from "../../../styles/OutOfFrame.module.css";

export default function TheOtherCaption({ picture, onBack }) {
  const [reverse, setReverse] = useState(false);
  const [caption, setCaption] = useState("");
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className={styles.study} aria-labelledby="other-caption-title">
      <h3 id="other-caption-title" ref={heading} tabIndex={-1}>The Other Caption</h3>
      <figure className={styles.captionPrint}>
        <div role="img" aria-label="A desk in lamplight. On it: a closed notebook, a pen, a loose sheet of writing and a coffee ring.">
          {picture}
        </div>
        <figcaption>Same print. Two slips of paper.</figcaption>
      </figure>
      <div className={styles.captionSlips}>
        <p>The notebook is closed, the pen laid neatly beside it.</p>
        <p>A line is crossed out. The last sentence stops halfway.</p>
      </div>
      <button type="button" aria-controls="caption-print-reverse" aria-expanded={reverse} onClick={() => setReverse((value) => !value)}>
        {reverse ? "Turn the print face up" : "Turn the print over"}
      </button>
      <div id="caption-print-reverse" hidden={!reverse} className={styles.captionReverse}>
        <p>The crossed-out line is on a loose sheet, not in the closed notebook. Neither slip mentions the coffee ring.</p>
        <label htmlFor="visitor-caption">What would you write on the back?</label>
        <textarea
          id="visitor-caption"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          rows={3}
          maxLength={240}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="visitor-caption-note"
        />
        <p id="visitor-caption-note" className={styles.captionNote}>Vanta doesn’t save or send your caption.</p>
        <details>
          <summary>Artist’s note</summary>
          <p>
            Both captions tell the truth. Neither invents a detail. The piece takes its cue
            from a tension in the 1980 essay{" "}
            <a href="https://waves.lima-city.de/dok/MindWar.pdf"><cite>From PSYOP to MindWar</cite></a>:
            the authors appeal to truth while arguing for control over what people get to see.
            Here the reader can look again and write their own line.
          </p>
        </details>
      </div>
      <button type="button" onClick={onBack}>Back to the desk photograph</button>
    </section>
  );
}
