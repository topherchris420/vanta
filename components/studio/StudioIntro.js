import styles from "../../styles/Studio.module.css";
import HorizonMark from "../HorizonMark";

// The first screen: the room, dimly lit, behind a few plain choices. It asks
// for nothing and plays nothing; it is gone the moment a choice is made.
export default function StudioIntro({ onEnter, onTour, onChordPress, lightControl, soundControl, webgl, entering }) {
  return (
    <section className={styles.intro} aria-labelledby="studio-title" data-webgl={webgl}>
      {lightControl}
      <div className={styles.introInner}>
        <p className={styles.introLabel}>
          <HorizonMark className={styles.introMark} />
          VANTA <span aria-hidden="true">/</span> Christopher Woodyard
        </p>
        <h1 id="studio-title" className={styles.introTitle}>Deus sive Natura</h1>
        <p className={styles.introLede}>
          Come in. I’ve left a little of myself in the music, the margins, and the light between rooms.
        </p>
        <div className={styles.introActions}>
          <button type="button" className={styles.primary} onClick={onEnter}>
            Enter the Studio <span className={styles.entryArrow} aria-hidden="true" />
          </button>
          <button type="button" className={styles.tourLink} onClick={onTour}>Guided Tour</button>
          <button type="button" className={styles.tourLink} onClick={onChordPress}>Play the Chord Press</button>
        </div>
        {entering && <p className={styles.introLoading} role="status">Opening the studio…</p>}
        <nav className={styles.introLinks} aria-label="Elsewhere in Vanta">
          <a href="/">Explore the Original Portfolio</a>
          <a href="/riemann">The Music of the Primes</a>
        </nav>
        <div className={styles.introFoot}>
          {soundControl}
          <p className={styles.introHint}>
            {webgl === "fallback"
              ? "This browser cannot draw the 3D studio, so it opens as a text index with every room, instrument and work."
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
