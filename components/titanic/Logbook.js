import styles from "../../styles/BoatDeck.module.css";
import hudText from "../../lib/titanic/hudText";
import surveyLib from "../../lib/titanic/survey";
import { Brand, Primary, Secondary } from "./RunHud";

const { TEXT } = hudText;
const { UI } = surveyLib;
const cx = (...names) => names.filter(Boolean).join(" ");

// The logbook (hud.gd logbook()): what is known about John and the band,
// the sources, and the crossing's controls. Reached from the title and
// the lab; BACK returns there, "Explore the ship" opens the survey.
export function Logbook({ onBack, onSurvey }) {
  const log = TEXT.log;
  return (
    <section
      className={styles.logbook}
      aria-label="Logbook"
      onKeyDown={(event) => {
        if (event.code === "Escape" || event.code === "Backspace") onBack();
      }}
    >
      <div className={styles.logColumn}>
        <Brand text={log.brand} />
        <h2 className={styles.logTitle}>{log.title}</h2>
        <span className={styles.logRule} aria-hidden="true" />
        {log.paragraphs.map((rows) => (
          <p key={rows[0]} className={styles.logPara}>
            {rows.join(" ")}
          </p>
        ))}
        <p className={cx(styles.mist, styles.logSource)}>
          {log.sources.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
        <div className={styles.logActions}>
          <Primary onClick={onBack}>{log.back}</Primary>
          <Secondary onClick={onSurvey}>{log.survey}</Secondary>
        </div>
      </div>
      <div className={styles.logColumn}>
        <p className={cx(styles.caps, styles.gold, styles.logHeading)}>{log.heading}</p>
        <span className={styles.logRule} aria-hidden="true" />
        <dl className={styles.logControls}>
          {log.controls.map(([name, keys]) => (
            <div key={name}>
              <dt className={styles.mist}>{name}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.logNotes}>
          {log.notes[0]} {log.notes[1]}
        </p>
        <p className={styles.logNotes}>
          {log.notes[2]} {log.notes[3]}
        </p>
      </div>
    </section>
  );
}

// The survey's panel (survey.gd paint()): the station, its two lines and
// the buttons; the picture behind it is the deck's.
export function SurveyPanel({ hud, touch, onStep, onReset, onDone }) {
  const sv = hud?.survey;
  if (!sv) return null;
  return (
    <section className={styles.survey} aria-label={`Ship survey: ${sv.name}`}>
      <div className={styles.surveyTop}>
        <Brand text={UI.brand} />
        <p className={cx(styles.caps, styles.gold, styles.surveyCount)}>{sv.label}</p>
      </div>
      <p className={cx(styles.mist, styles.surveyHint)}>{touch ? UI.controls.touch : UI.controls.keys}</p>
      <div className={styles.surveyPanel}>
        <div className={styles.surveyWords} aria-live="polite">
          <h2 className={styles.surveyName}>{sv.name}</h2>
          <p>{sv.lines[0]}</p>
          <p>{sv.lines[1]}</p>
        </div>
        <div className={styles.surveyButtons}>
          <Secondary onClick={() => onStep(-1)}>{UI.prior}</Secondary>
          <Primary onClick={() => onStep(1)}>{UI.next}</Primary>
          <Secondary onClick={onReset}>{UI.reset}</Secondary>
          <Secondary onClick={onDone}>{UI.done}</Secondary>
        </div>
      </div>
      {sv.fade > 0 && <div className={styles.surveyFade} style={{ opacity: sv.fade / surveyLib.FADE }} aria-hidden="true" />}
    </section>
  );
}
