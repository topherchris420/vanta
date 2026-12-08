import { useState } from "react";
import figure from "../../../lib/studio/italianFigure";
import styles from "../../../styles/ItalianFigure.module.css";

export default function ItalianFigure() {
  const [raking, setRaking] = useState(false);
  return (
    <div className={styles.study}>
      <figure id="italian-slate-view" data-light={raking ? "side" : "soft"}>
        <svg viewBox="0 0 280 220" role="img"
          aria-label="A pale figure on gray slate: outstretched arms, widely spaced legs, an arch above the head, and a mark on either side of the torso.">
          <defs>
            <linearGradient id="italian-stone" x2={raking ? ".34" : ".86"} y2="1">
              <stop stopColor={raking ? "#876e55" : "#666b65"} />
              <stop offset="1" stopColor="#303431" />
            </linearGradient>
            <pattern id="italian-grain" width="19" height="13" patternUnits="userSpaceOnUse">
              <path d="M1 5h3m3 6 2-.5m6-5 2 .5m-4-5h1.5" stroke="#dfd5b9" opacity=".19" />
              <path d="M3 9h2m5-6 3-1m3 9h2" stroke="#171e1a" opacity=".45" />
            </pattern>
          </defs>
          <path fill="#2a241e" d="M0 0h280v220H0z" />
          <path d="m28 15 222 5 9 15 7 156-12 15-229-4-8-21 1-153z" fill="#171813" transform="translate(3 5)" />
          <path d="m28 15 222 5 9 15 7 156-12 15-229-4-8-21 1-153z" fill="url(#italian-stone)" stroke="#827760" />
          <path d="m28 15 222 5 9 15 7 156-12 15-229-4-8-21 1-153z" fill="url(#italian-grain)" />
          <g transform="translate(42 24) scale(1.09 .97)">
            {raking && <g transform="translate(2.4 1)" fill="#30291f">{figure.MARKS.map((d) => <path key={d} d={d} />)}</g>}
            <g fill={raking ? "#ebd1a2" : "#c5c2ae"}>{figure.MARKS.map((d) => <path key={d} d={d} />)}</g>
          </g>
        </svg>
        <figcaption aria-live="polite">
          {raking ? "Side light catches the edges. The marks haven’t moved." : "A studio sketch of a rock-art figure labeled “Italy” in a comparison image."}
        </figcaption>
      </figure>
      <button type="button" aria-controls="italian-slate-view" aria-pressed={raking} onClick={() => setRaking((value) => !value)}>
        Light from the side
      </button>
      <details>
        <summary>Source note</summary>
        <p>
          An original redraw of the figure labeled “Italy” in the reference montage. Figure 14 of{" "}
          <a href={figure.STUDY_SOURCE}>Anthony L. Peratt’s 2003 paper</a> shows related figures but does not confirm this sketch’s location. The light here is
          illustrative, not a record of the original rock surface. Peratt proposed an ancient
          aurora as one interpretation; a resemblance doesn’t establish what the original artists depicted.
        </p>
      </details>
    </div>
  );
}
