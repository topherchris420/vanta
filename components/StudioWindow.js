import { useRef } from "react";
import styles from "../styles/Home.module.css";

// The studio across the full width of the page, by day and after dark. Both
// pictures use the same camera in the studio’s High graphics tier. One
// native slider draws the evening across the
// room, so it works by touch, by mouse and by arrow keys.
const START = 56;
// The 16:9 still covers at least 24rem of height, even on a narrow phone.
const IMAGE_SIZES = "max(100vw, 42.667rem)";

export default function StudioWindow() {
  const roomRef = useRef(null);

  return (
    <section className={styles.studioWindow} aria-labelledby="studio-window-title">
      <div className={styles.studioRoom} ref={roomRef} style={{ "--dusk": `${START}%` }}>
        <img
          src="/studio/window-day.webp"
          srcSet="/studio/window-day-960.webp 960w, /studio/window-day.webp 1600w"
          sizes={IMAGE_SIZES} width="1600" height="900" loading="lazy" decoding="async"
          alt="The studio’s main hall in the afternoon: sunlight crossing an oak floor and a red rug, a desk, and a lake beyond the windows."
        />
        <img
          className={styles.studioNight}
          src="/studio/window-night.webp"
          srcSet="/studio/window-night-960.webp 960w, /studio/window-night.webp 1600w"
          sizes={IMAGE_SIZES} width="1600" height="900" loading="lazy" decoding="async"
          alt="The same room after dark, lit by its lamps and screens."
        />
        <span className={styles.studioDusk} aria-hidden="true" />
        <input
          type="range" min="0" max="100" step="1" defaultValue={START}
          aria-label="Draw the evening across the studio"
          aria-valuetext={`Daylight over ${START}% of the picture`}
          onInput={(event) => {
            const { value } = event.currentTarget;
            roomRef.current.style.setProperty("--dusk", `${value}%`);
            event.currentTarget.setAttribute("aria-valuetext", `Daylight over ${value}% of the picture`);
          }}
        />
      </div>
      <div className={styles.studioWindowCopy}>
        <h2 id="studio-window-title">Deus sive Natura</h2>
        <p>
          A studio you can walk through, with the work on its walls. Turn on
          Ultra lighting and a renderer written for this room traces the light
          live in your browser. Drag across these studio views
          to bring on the evening.
        </p>
        <div className={styles.heroActions}>
          <a href="/studio" className={styles.signalPrimary}>Walk in</a>
          <a href="/studio?tier=ultra" className={styles.heroQuiet}>Walk in with Ultra lighting</a>
        </div>
        <p className={styles.studioWindowNote}>Ultra needs WebGPU and suits a recent graphics card. Without it, the studio opens with lighter graphics.</p>
      </div>
    </section>
  );
}
