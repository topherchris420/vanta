import { StudyName } from "./shared";
import styles from "../../styles/Autopoiesis.module.css";
import cut from "../../styles/FifthString.module.css";

export default function CardFilm() {
  return (
    <section className={styles.work+" "+cut.screening} aria-label="After You exhibition film">
      <div className={cut.projector}>
        <video controls playsInline preload="metadata" poster="/autopoiesis/walk-for-two-cards.webp"
          src="/autopoiesis/walk-for-two-cards.mp4" aria-label="A Walk for Two Cards" aria-describedby="walk-story">
          <track kind="captions" src="/autopoiesis/walk-for-two-cards.vtt" srcLang="en" label="English" />
        </video>
        <div className={cut.reel}>
          <a href="#ix">← Back to After You</a>
          <span>1:12 · Stereo</span>
        </div>
      </div>
      <div className={styles.controls+" "+cut.cues}>
        <StudyName number="IX">A Walk for <br /><em>Two Cards</em></StudyName>
        <p>Listen for the space between the knocks. At 0:30, as the two pictures meet, a chord fills it.</p>
        <details className={styles.details}>
          <summary>Film description</summary>
          <p id="walk-story">In a dark gallery, the camera moves toward two faces in red and blue. Bright folds come loose and scatter across the room. Two views of the portrait face each other like the halves of an open book. We move close enough to lose sight of the pair, then see both again.</p>
        </details>
        <div className={cut.reel}>
          <a href="#viii-film">VIII · What the Eye Owes ↗</a>
          <a href="#x-film">X · Between Two Ears ↗</a>
        </div>
      </div>
    </section>
  );
}
