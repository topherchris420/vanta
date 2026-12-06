import { useEffect, useRef, useState } from "react";
import TheOtherCaption from "./TheOtherCaption";
import styles from "../../../styles/OutOfFrame.module.css";

// Both views are the same drawing. The print changes the boundaries,
// not what happened on the desk.
function Desk({ wide }) {
  return (
    <svg
      viewBox={wide ? "0 0 510 306" : "92 49 255 153"}
      aria-hidden="true"
      className={styles.drawing}
    >
      <defs>
        <linearGradient id="frame-wood" x1="0" y1="0" x2="0.8" y2="1">
          <stop stopColor="#463028" />
          <stop offset=".62" stopColor="#77513b" />
          <stop offset="1" stopColor="#332824" />
        </linearGradient>
        <radialGradient id="frame-light" cx=".52" cy=".27" r=".65">
          <stop stopColor="#ffe1a1" stopOpacity=".34" />
          <stop offset="1" stopColor="#f8cc91" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="frame-page" x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="#ae936d" />
          <stop offset=".28" stopColor="#ebd3a3" />
          <stop offset=".52" stopColor="#f2deb4" />
          <stop offset="1" stopColor="#c9ab81" />
        </linearGradient>
        <pattern id="frame-tooth" width="23" height="19" patternUnits="userSpaceOnUse">
          <path d="M2 3h1M8 10l1-.6M11 2h.7M4 15h1.2M18 13h.7M22 6h.6M13 17h1" stroke="#fff3cf" opacity=".22" />
          <path d="M4 7h.7M14 6h1M19 1h.5M12 12h.6M19 16h.6" stroke="#271b15" opacity=".32" />
        </pattern>
      </defs>
      <path fill="url(#frame-wood)" d="M0 0h510v306H0z" />
      <path d="M0 37C119 24 254 55 510 29M0 77c164-9 261 26 510-8M0 92c107-9 345 16 510-5M0 173c164 12 360-18 510-9M0 211c173 7 285-19 510-8M0 293c149-12 246 2 510-16" stroke="#2c1f19" strokeOpacity=".44" fill="none" />
      <path fill="url(#frame-light)" d="M0 0h510v306H0z" />
      {/* The untouched notebook and pen in the print. */}
      <g transform="rotate(-8 216 122)">
        <path fill="#2d2420" opacity=".69" d="M139 79h167v102H139z" transform="translate(5 9)" />
        <rect x="137" y="75" width="165" height="104" rx="4" fill="#252c29" stroke="#121915" />
        <path fill="#bba983" d="M141 168h155l-2 8H144z" />
        <rect x="138" y="75" width="160" height="96" rx="4" fill="#3f4b40" />
        <path d="M146 79v84m4-84v84M154 80h137v84H154" stroke="#82917b" strokeOpacity=".5" fill="none" />
        <path d="M202 112h52v18h-52z" fill="#c4b28c" />
        <path d="M212 118c10-2 19 3 32 0m-29 5c7-1 14 1 26-1" stroke="#645346" fill="none" />
      </g>
      <g transform="rotate(12 318 121)">
        <rect x="315" y="88" width="6" height="69" rx="3" fill="#25201b" />
        <path d="M315 104h6m-6 4h6m-6 39h6" stroke="#c9a56a" />
      </g>
      {/* Beyond the print: a mug ring and the active, unfinished page. */}
      <ellipse cx="398" cy="85" rx="25" ry="24" fill="none" stroke="#492b20" strokeWidth="3" strokeDasharray="43 6 53 4 36 15" opacity=".72" />
      <ellipse cx="399" cy="84" rx="21" ry="22" fill="none" stroke="#b88158" opacity=".48" />
      <g transform="rotate(7 360 223)">
        <path d="M286 174h153l17 88-168 15z" transform="translate(5 7)" fill="#211711" opacity=".58" />
        <path d="M286 174h153l17 88-168 15z" fill="url(#frame-page)" />
        <path d="m439 174 2 17 11-2" fill="#baa17f" />
        <path d="M298 207l139-6m-138 18 139-6m-138 18 140-6m-139 18 142-6m-141 18 144-9" stroke="#947959" opacity=".44" fill="none" />
        <path d="M310 213c8-5 17 2 26-2s18 2 27-2 24 1 38-2m-91 21c10-5 19 0 26-3s16 3 23-1 21 1 32-2m-81 22c8-6 17 0 27-5s14 4 24-1" stroke="#3f362c" strokeWidth="1.7" fill="none" strokeLinecap="round" />
        <path d="M305 228l90-9m-87 10 86-10" stroke="#63372d" strokeWidth="1.6" />
      </g>
      <path d="M70 233l102-16 2 6-102 16-12-1z" fill="#ba9467" />
      <path d="M70 233l2 6-12-1z" fill="#4d3b31" />
      <path fill="url(#frame-tooth)" d="M0 0h510v306H0z" opacity=".37" />
    </svg>
  );
}

export default function OutOfFrame({ object }) {
  const [wide, setWide] = useState(false);
  const [companion, setCompanion] = useState(false);
  const [discovered, setDiscovered] = useState(false);
  const companionButton = useRef(null);
  const restoreFocus = useRef(false);
  const pictureId = object.id + "-picture";

  useEffect(() => {
    if (!companion && restoreFocus.current) {
      companionButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [companion]);

  if (companion) {
    return (
      <TheOtherCaption
        picture={<Desk wide />}
        onBack={() => {
          restoreFocus.current = true;
          setCompanion(false);
        }}
      />
    );
  }

  function movePrint() {
    if (!wide) setDiscovered(true);
    setWide((value) => !value);
  }
  return (
    <div className={styles.study}>
      <p>A little print, left beside the keyboard.</p>
      <figure id={pictureId} className={styles.figure} data-view={wide ? "desk" : "print"}>
        <Desk wide={wide} />
        <figcaption aria-live="polite">
          {wide
            ? "The notebook and pen haven't moved. Beyond the crop: a coffee ring, a line crossed out, and a sentence left unfinished."
            : "In the print: a closed notebook and a pen, lined up in the light."}
        </figcaption>
      </figure>
      <button type="button" aria-controls={pictureId} onClick={movePrint}>
        {wide ? "Pick it up again" : "Set the photograph down"}
      </button>
      {discovered && (
        <button ref={companionButton} type="button" onClick={() => setCompanion(true)}>
          Read the captions beside the print
        </button>
      )}
    </div>
  );
}
