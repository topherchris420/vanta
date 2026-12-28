import styles from "../../../styles/Studio.module.css";
import { ExternalLink } from "../Prose";
import snapshot from "../../../lib/studio/collectorCards";

const museum = "https://www.vangoghmuseum.nl/en/about/collaborate/van-gogh-museum-brand-licenses/a-z/pokemon-x-van-gogh-museum";

export default function CollectorCards() {
  return (
    <section className={styles.collectorExhibit} aria-label="Collection catalogue">
      <header>
        <p className={styles.eyebrow}>The collection · {snapshot.cards.length} cards</p>
        <p className={styles.collectorTotal}>{snapshot.usd(snapshot.totalCents)}</p>
        <p className={styles.meta}>Sum of Courtyard’s estimated fair market values on <time dateTime={snapshot.snapshotDate}>28 December 2026</time>. USD; not a live quote, appraisal or guaranteed sale price.</p>
      </header>
      <p className={styles.meta}>Original graded-card images are available in the linked Courtyard collection; no third-party imagery is embedded here.</p>
      <ol className={styles.collectorCards}>
        {snapshot.cards.map((card, index) => (
          <li key={card.id}>
            <span className={styles.collectorIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <div>
              <h4>{card.name}</h4>
              <p>{card.edition}</p>
              <p className={styles.meta}>{card.grade}</p>
              <p className={styles.collectorValue}>{snapshot.usd(card.fmvCents)} <span>estimated FMV</span></p>
              {card.id === "grey-felt-hat" && (
                <p className={styles.collectorCurator}>Illustrator Naoyo Kimura reimagined Van Gogh’s 1887 self-portrait for the 2023 collaboration. <ExternalLink href={museum}>Read the museum’s story.</ExternalLink></p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
