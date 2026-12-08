import HorizonMark from "./HorizonMark";
import shelf from "../data/experiments";
import styles from "../styles/ExperimentFrame.module.css";

// The open experiments are one series. Every page opens with the same bar
// (where the shelf is, which plate this is, the two other ways in) and closes
// by handing on to the next plate, so a visitor can read all seven in order
// without going back to the shelf. Both read their place from the shelf.
//
// Plain anchors on purpose: every experiment owns an AudioContext, and a full
// load keeps the site's contract that each page begins silent.

const two = (value) => String(value).padStart(2, "0");

export function ExperimentNav({ href }) {
  const { number, total } = shelf.seriesAt(href);
  return (
    <nav className={styles.bar} aria-label="Experiment navigation">
      <a className={styles.shelf} href="/#experiments">
        <HorizonMark className={styles.mark} />
        <span>Open experiments</span>
      </a>
      <p className={styles.place}>
        <span aria-hidden="true">
          <b>{two(number)}</b> / {two(total)}
        </span>
        <span className={styles.hidden}>{`Experiment ${number} of ${total}`}</span>
      </p>
      <span className={styles.elsewhere}>
        <a href="/studio">Studio</a>
        <a href="/research">Research atlas</a>
      </span>
    </nav>
  );
}

export function ExperimentNext({ href }) {
  const { number, total, next, previous, wraps } = shelf.seriesAt(href);
  const nextNumber = wraps ? 1 : number + 1;
  return (
    <>
    <nav className={styles.handoff} aria-label="Continue the series">
      <a className={styles.next} href={next.href} rel={wraps ? undefined : "next"}>
        <span className={styles.label}>
          {wraps ? "Begin again" : "Next experiment"}
          <span aria-hidden="true">{` · ${two(nextNumber)} / ${two(total)}`}</span>
        </span>
        <span className={styles.title}>
          {next.title}
          <span className={styles.arrow} aria-hidden="true">→</span>
        </span>
        <span className={styles.action}>{next.action}</span>
      </a>
      <ol className={styles.contents} aria-label="All open experiments">
        {shelf.experiments.map((entry, index) => (
          <li key={entry.href}>
            {entry.href === href ? (
              <span aria-current="page">
                <b aria-hidden="true">{two(index + 1)}</b> {entry.title}
              </span>
            ) : (
              <a href={entry.href} rel={entry === previous ? "prev" : undefined}>
                <b aria-hidden="true">{two(index + 1)}</b> {entry.title}
              </a>
            )}
          </li>
        ))}
      </ol>
    </nav>
    <p className={styles.colophon}>Vanta / an instrument for noticing.</p>
    </>
  );
}
