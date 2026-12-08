import { useState } from "react";
import styles from "../../../styles/SecondDraft.module.css";

// The long arc is copied exactly. The dead-end arc and guide marks stay on
// the bottom sheet; only the branch lines are new.
const spine = "M133 168C164 151 185 118 202 88s45-45 73-42";

function Drawing({ lifted }) {
  return (
    <svg className={styles.drawing} viewBox="0 0 360 231" aria-hidden="true">
      <defs>
        <linearGradient id="draft-desk" x1="0" y1="1" x2="1" y2=".05">
          <stop stopColor="#2b241f" />
          <stop offset="1" stopColor="#704a32" />
        </linearGradient>
        <linearGradient id="draft-sheet" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e5d2aa" />
          <stop offset="1" stopColor="#b99d73" />
        </linearGradient>
        <linearGradient id="draft-vellum" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff3d7" stopOpacity=".91" />
          <stop offset="1" stopColor="#f3dfb9" stopOpacity=".71" />
        </linearGradient>
        <pattern id="draft-grain" width="17" height="11" patternUnits="userSpaceOnUse">
          <path d="M2 4h.7m5 4h1m5-7h.7m2 8h.5" stroke="#39281b" opacity=".17" />
          <path d="M2 9h1m4-7h1m5 4h.7" stroke="#fff7e0" opacity=".31" />
        </pattern>
      </defs>
      <path d="M0 0h360v231H0z" fill="url(#draft-desk)" />
      <path d="M0 29c94 14 240-14 360-2M0 65C140 73 220 39 360 58M0 196c93 9 221-21 360-3M0 218c110 7 257-18 360-4" stroke="#271b17" strokeOpacity=".44" fill="none" />
      <g transform="rotate(-5 180 118)">
        <path d="M69 33h230v169H69z" transform="translate(5 7)" fill="#211711" opacity=".68" />
        <path d="M69 33h230v169H69z" fill="url(#draft-sheet)" />
        <path d="M69 33h230v169H69z" fill="url(#draft-grain)" />
        <g fill="none" strokeLinecap="round">
          <path d="M94 167h156M133 182V66m-9 102h18m-9-9v18m67-80h10m-5-5v10" stroke="#655848" strokeDasharray="2 4" opacity=".57" />
          <path d="M133 168c-9-24-12-54 5-76 11-16 32-27 55-21" stroke="#73594b" strokeWidth="1.6" />
          <path d="M133 168c23-8 35-18 44-27 32-27 52-33 84-30" stroke="#73594b" strokeWidth="1.2" />
          <path d={spine} stroke="#453c31" strokeWidth="2.2" />
          <path d="m141 103 7-11m-1 18 10-15m-5 18 9-12m11 43 6 3m-2-8 6 4" stroke="#7c6450" />
          <path d="M89 183c8-3 14 2 22-1m-22 5c3 0 6-2 13-1" stroke="#8f6d54" />
        </g>
        {lifted ? (
          <g>
            <path d="M79 40h212l-7 38H86z" fill="#5c412e" opacity=".23" />
            <path d="M79 40l12-29c56 5 137 3 184 0l16 29z" fill="url(#draft-vellum)" stroke="#e7cda4" />
            <path d="M97 15c50 5 129 3 176 0M85 37h200" stroke="#8b674a" strokeOpacity=".55" fill="none" />
          </g>
        ) : (
          <g>
            <path d="M79 40h212v127l-19 26H79z" fill="url(#draft-vellum)" stroke="#e7cda4" />
            <path d="M79 40h212v127l-19 26H79z" fill="url(#draft-grain)" opacity=".6" />
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={spine} stroke="#49362b" strokeWidth="2.35" />
              <path d="M160 149c1-21 10-38 30-50-2 22-13 41-30 50Zm26-33c15-8 35-11 53-4-20 13-39 14-53 4Zm18-30c4-17 13-28 28-33-3 13-11 26-28 33Zm25-26c15-3 33 1 44 11-17 4-33-1-44-11Z" stroke="#593b2c" strokeWidth="1.65" />
              <path d="M172 136l10-20m24 4 13-3m-7-40 6-9m30-4 12 3" stroke="#8a5941" opacity=".75" />
            </g>
            <path d="m272 193 4-21 15-5z" fill="#f8ebce" stroke="#a98d67" />
          </g>
        )}
      </g>
    </svg>
  );
}

export default function SecondDraft({ object }) {
  const [lifted, setLifted] = useState(false);
  const figureId = `${object.id}-drawing`;
  return (
    <div className={styles.study}>
      <p>Two sheets, held together at one edge.</p>
      <figure id={figureId} data-paper={lifted ? "lifted" : "lowered"}>
        <Drawing lifted={lifted} />
        <figcaption aria-live="polite">
          {lifted
            ? "Underneath: three pencilled arcs and a few guide marks. One arc climbs to the top of the page."
            : "On the tracing paper: that same rising arc is the stem of a sprig. Other pencil arcs show through beneath it."}
        </figcaption>
      </figure>
      <button type="button" aria-controls={figureId} onClick={() => setLifted((value) => !value)}>
        {lifted ? "Lower the tracing paper" : "Lift the tracing paper"}
      </button>
    </div>
  );
}
