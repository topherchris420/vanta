import { ExperimentEtching } from "./ExperimentEtching";
import HorizonMark from "./HorizonMark";
import shelf from "../data/experiments";
import styles from "../styles/ExperimentFrame.module.css";

// The open experiments are one series. Every page opens with the same bar
// (where the shelf is, which plate this is, the two other ways in) and closes
// by handing on to the next plate, so a visitor can read the series in order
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
  const { number, total, next, previous } = shelf.seriesAt(href);
  // The series loops, but only true neighbours are marked next and prev.
  const first = number === 1;
  const last = number === total;
  return (
    <>
      <nav className={styles.handoff} aria-label="Continue the series">
        <a className={styles.next} href={next.href} rel={last ? undefined : "next"}>
          <span className={styles.nextEtching}><ExperimentEtching href={next.href} /></span>
          <span className={styles.label}>
            {last ? "Begin again" : "Next experiment"}
            <span aria-hidden="true">{` · ${two(last ? 1 : number + 1)} / ${two(total)}`}</span>
          </span>
          <span className={styles.title}>
            {next.title}
            {/* A no-break space keeps the arrow on the title's last line. */}
            {"\u00a0"}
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
                <a href={entry.href} rel={entry === previous && !first ? "prev" : undefined}>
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
