import { useEffect, useState } from "react";
import styles from "../../styles/Studio.module.css";
import HorizonMark from "../HorizonMark";

// The first screen: the room, dimly lit, behind a few plain choices. It asks
// for nothing and plays nothing. The buttons need React, not the 3D room.
export default function StudioIntro({ onPortrait, onEnter, onTour, onChordPress, lightControl, soundControl, webgl, entering, ultra, onUltra, ready, roomStatus }) {
  const [closeUp, setCloseUp] = useState(false);
  const portrait = closeUp && Boolean(onPortrait);
  function changeShot(show) {
    onPortrait(show);
    setCloseUp(show);
  }
  useEffect(() => {
    if (!portrait) return;
    const dismiss = event => {
      if (event.key === "Escape") {
        onPortrait(false);
        setCloseUp(false);
      }
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [portrait, onPortrait]);
  return (
    <section className={styles.intro} aria-labelledby={portrait ? undefined : "studio-title"}
      aria-label={portrait ? "Artist portrait" : undefined} data-webgl={webgl} data-portrait={portrait}>
      {lightControl}
      {onPortrait && (
        <button className={styles.portraitButton} type="button" onClick={() => changeShot(!portrait)}
          aria-keyshortcuts={portrait ? "Escape" : undefined}>
          {portrait ? "Back to the Hall" : "Artist portrait"}
        </button>
      )}
      <div className={styles.introInner} hidden={portrait}>
        <p className={styles.introLabel}>
          <HorizonMark className={styles.introMark} />
          VANTA <span aria-hidden="true">/</span> Christopher Woodyard
        </p>
        <h1 id="studio-title" className={styles.introTitle}>Deus sive Natura</h1>
        <p className={styles.introLede}>
          Come in. I’ve left a little of myself in the music, the margins, and the light between rooms.
        </p>
        <div className={styles.introActions}>
          <button id="studio-enter" type="button" className={styles.primary} disabled={!ready} aria-busy={entering} onClick={onEnter}>
            Enter the Studio <span className={styles.entryArrow} aria-hidden="true" />
          </button>
          <button type="button" className={styles.tourLink} disabled={!ready} onClick={onTour}>Guided Tour</button>
          {/* Only a return from the pending press mounts this screen ready and idle. */}
          <button type="button" className={styles.tourLink} disabled={!ready} autoFocus={ready && !entering} onClick={onChordPress}>Play the Chord Press</button>
        </div>
        {roomStatus}
        {ultra && (
          <p className={styles.introUltra}>
            {ultra === "on" ? "Ultra lighting is on. Your graphics card is tracing the light live."
              : ultra === "starting" ? "Starting Ultra lighting. You can walk in while it warms up."
              : <>
                  <button type="button" className={styles.tourLink} onClick={onUltra}>Turn on Ultra lighting</button>
                  <span>Traces the light live. Best on a recent graphics card.</span>
                </>}
          </p>
        )}
        <nav className={styles.introLinks} aria-label="Elsewhere in Vanta">
          <a href="/">Explore the Original Portfolio</a>
          <a href="/riemann">The Music of the Primes</a>
        </nav>
        <div className={styles.introFoot}>
          {soundControl}
          <p className={styles.introHint}>
            {webgl === "fallback"
              ? "Explore every room and instrument in the index. You can make and reopen prints here."
              : <>
                  <span className={styles.keysHint}>Walk with WASD or arrows. Drag to look, or press L for mouse look. M opens the map.</span>
                  <span className={styles.tapHint}>Move with the pad, drag to look and tap an object to use it.</span>
                </>}
          </p>
        </div>
      </div>
    </section>
  );
}
