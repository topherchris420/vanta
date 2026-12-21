import { clock, label } from "./player";
import styles from "../../styles/Autopoiesis.module.css";

export function Listen({ player, disabled, compact = false }) {
  const { state, toggle, time, total } = player;
  return (
    <button
      type="button"
      className={styles.listen}
      onClick={toggle}
      disabled={disabled && !["loading", "running"].includes(state)}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="currentColor">
        <path d={state === "running" ? "M2 2h4v12H2zM10 2h4v12h-4z" : state === "loading" ? "M2 2h12v12H2z" : "M3 1l12 7-12 7z"} />
      </svg>
      {label[state]}{compact && <span className={styles.only}> {clock(time)} of {clock(total)}</span>}
    </button>
  );
}

export function Transport({ player, name, reset, disabled, children }) {
  return (
    <>
      <div className={styles.transport}>
        <Listen player={player} disabled={disabled} />
        <button type="button" className={styles.reset} onClick={reset} aria-label="Reset study">Reset</button>
        <span className={styles.clock}>{clock(player.time)} <span>/ {clock(player.total)}</span></span>
      </div>
      <progress className={styles.progress} aria-label="Time elapsed" value={player.time} max={player.total} />
      <div className={styles.legend}>
        <span>{name}</span>
        {children}
      </div>
      {player.state === "error" && (
        <p role="alert">Sound unavailable. Check the connection and try again. The print still works.</p>
      )}
    </>
  );
}

export function SaveTake({ player, title, buttonText = "Save take ↓", onSaved }) {
  const ready = player.state === "done" || (player.state === "paused" && player.time >= 1);
  return ready && <button type="button" onClick={() => { if (player.saveTake(title)) onSaved?.(); }}>{buttonText}</button>;
}

export function StudyName({ children, number }) {
  return (
    <header className={styles.identity}>
      <div className={styles.edition}><span>Autopoiesis</span><span aria-hidden="true">/</span> Study {number}</div>
      <h2>{children}</h2>
    </header>
  );
}
