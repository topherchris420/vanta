import hudText from "../../lib/titanic/hudText";
import styles from "../../styles/BoatDeck.module.css";
import { Brand, Primary, Secondary } from "./RunHud";

const { TEXT, labTip, replyAlpha, struck, summary, tipAlpha } = hudText;

const cx = (...names) => names.filter(Boolean).join(" ");
const STROKES = 47;

// One of the lab's six notes as hud.gd's home() draws it: a waveform of 47
// strokes that swells when struck; the sixth, D5, waits for 4.71 s.
function Wave({ index, note, time, age, answer, onChime }) {
  const hit = struck(age);
  const strength = (index === 5 ? answer : 0.91) + hit * 0.34;
  return (
    <button
      type="button"
      className={cx(styles.wave, index === 5 && styles.sixth)}
      style={{ "--hit": hit, "--strength": strength }}
      aria-label={`${index + 1}    /    ${note}`}
      onClick={() => onChime(index)}
    >
      <span className={styles.strokes} aria-hidden="true">
        {Array.from({ length: STROKES }, (_, j) => {
          const k = j / (STROKES - 1);
          const pulse = Math.abs(Math.sin(j * (1.241 + index * 0.06) + time * 1.9) * Math.sin(j * 2.1));
          const dy = (5 + pulse * 55) * Math.sin(Math.PI * k) * strength;
          return <i key={j} style={{ height: Math.max(1, 2 * dy) }} />;
        })}
      </span>
      <span className={styles.caps} aria-hidden="true">{`${index + 1}    /    ${note}`}</span>
    </button>
  );
}

// The lab, after the hymn (home): the passage, the six notes to play, a
// reply from the deck to 1-6-1-2, and the crossing again.
export default function Lab({ hud, touch, onChime, onAgain, onLog }) {
  if (!hud || hud.phase !== "return") return null;
  const answer = tipAlpha(hud.time);
  const reply = replyAlpha(hud.reply);
  return (
    <section className={styles.lab} aria-label="The lab">
      <Brand text={TEXT.home.brand} />
      <h2 className={styles.headline}>{TEXT.home.title}</h2>
      <p className={styles.lede}>{TEXT.home.lede}</p>
      <p className={cx(styles.mist, styles.summary)}>{summary(hud)}</p>
      <div className={styles.waves}>
        {TEXT.home.notes.map((note, i) => (
          <Wave key={note} index={i} note={note} time={hud.time} age={hud.tones[i]} answer={answer} onChime={onChime} />
        ))}
      </div>
      {hud.subtitle ? (
        <p className={styles.labLine}>{hud.subtitle}</p>
      ) : (
        <p className={styles.labTip}>
          <span style={{ opacity: answer }}>{labTip(touch)}</span>
          {reply > 0 && (
            <span className={styles.reply} style={{ opacity: reply }}>
              {TEXT.home.reply}
            </span>
          )}
        </p>
      )}
      <div className={styles.choices}>
        <Primary onClick={onAgain}>{TEXT.home.again}</Primary>
        <Secondary onClick={onLog}>{TEXT.home.log}</Secondary>
      </div>
    </section>
  );
}
