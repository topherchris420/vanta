import { useRef, useState } from "react";
import { StudyName } from "./shared";
import styles from "../../styles/Autopoiesis.module.css";
import cut from "../../styles/FifthString.module.css";

export default function EyeFilm() {
  const reel = useRef(null);
  const [error, setError] = useState(false);

  function compare(start) {
    const movie = reel.current;
    // Bars 22–23 repeat the attacks in bars 12–13. Preserve the offset
    // even when paused, so a visitor can inspect both halves of one cut.
    const other = start === 30 ? 55 : 30;
    const offset = movie.currentTime - other;
    const crossing = offset >= 0 && offset < 5;
    movie.currentTime = start + (crossing ? offset : 0);
    if (!crossing && movie.paused) {
      movie.play().catch(e => { if (e.name !== "AbortError") setError(true); });
    }
  }

  return (
    <section className={styles.work+" "+cut.screening} aria-label="Borrowed Consonants exhibition film">
      <div className={cut.projector}>
        <video ref={reel} controls playsInline preload="metadata" poster="/autopoiesis/what-the-eye-owes.webp"
          src="/autopoiesis/what-the-eye-owes.mp4" aria-label="What the Eye Owes" aria-describedby="eye-story"
          onError={() => setError(true)} onPlaying={() => setError(false)}>
          <track kind="captions" src="/autopoiesis/what-the-eye-owes.vtt" srcLang="en" label="English" />
        </video>
        <div className={cut.reel}>
          <a href="#viii">← Back to Borrowed Consonants</a>
          <span>1:30 · Stereo</span>
        </div>
      </div>
      <div className={styles.controls+" "+cut.cues}>
        <StudyName number="VIII">What the <br /><em>Eye Owes</em></StudyName>
        <p>Twenty-six clicks take the picture apart. Twenty-five seconds later, the other ear gives it back.</p>
        <div className={cut.actions}>
          <button type="button" className={styles.listen} onClick={() => compare(30)}>0:30 · Take</button>
          <button type="button" onClick={() => compare(55)}>0:55 · Return</button>
        </div>
        <p>Pause in either five-second passage. Choose the other to see where the missing strips went.</p>
        {error && <p role="alert">Try the player controls or <a href="/autopoiesis/what-the-eye-owes.mp4">open the film directly</a>.</p>}
        <details className={styles.details}>
          <summary>Film description &amp; credits</summary>
          <p id="eye-story">A blue head shoots red rods out of its eyes. Two heads exchange their paint, then vanish strip by strip. Through a slit in the red, a green paper bellows opens. The strips return in a mirror image. A brass bead skips across red keys and rolls away. The head falls forward, leaving a small red print.</p>
          <p>From Christopher Woodyard’s impasto portrait, <em>Green Machine</em> cover and recordings. Codex composed the SuperCollider score and edited the five shots generated in Higgsfield. Vers3Dynamics, 2026.</p>
        </details>
        <div className={cut.reel}>
          <a href="#ix-film">IX · A Walk for Two Cards ↗</a>
          <a href="#x-film">X · Between Two Ears ↗</a>
        </div>
      </div>
    </section>
  );
}
