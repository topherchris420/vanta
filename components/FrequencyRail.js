import { useRef } from "react";
import signalExperience from "../lib/signalExperience";
import styles from "../styles/Home.module.css";

const { createFrequencyRailItems, resolveRailKeyIndex } = signalExperience;

function NoteTrace({ frequency }) {
  const d = Array.from({ length: 61 }, (_, x) => {
    const t = x / 60;
    const sample = Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * (frequency / 115) * t);
    return `${x ? "L" : "M"}${x} ${(12 + 9 * sample).toFixed(2)}`;
  }).join(" ");
  return <svg className={styles.editionTrace} aria-hidden="true" viewBox="0 0 60 24">
    <path d="M0 12H60" opacity=".23" /><path d={d} />
  </svg>;
}

export default function FrequencyRail({
  channels,
  activeId,
  chordIds = [],
  onPreview,
  onPreviewEnd,
}) {
  const items = createFrequencyRailItems(channels, activeId, chordIds);
  const linkRefs = useRef([]);

  // Arrow keys move focus along the rail like a tuner dial; focus already
  // drives the preview, so tuning by keyboard previews exactly like hovering.
  const tune = (event) => {
    const index = linkRefs.current.indexOf(event.target);
    const nextIndex = resolveRailKeyIndex({
      key: event.key,
      index,
      count: items.length,
    });

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    linkRefs.current[nextIndex]?.focus();
  };

  return (
    <nav
      className={styles.frequencyRail}
      aria-label="Signal channels"
      aria-describedby="frequency-rail-hint"
    >
      <p id="frequency-rail-hint" className={styles.visuallyHidden}>
        Use the arrow keys to tune between channels.
      </p>
      <ol className={styles.frequencyRailList} onKeyDown={tune}>
        {items.map((item, index) => {
          const preview = () => onPreview(item.previewId);

          return (
            <li key={item.id} className={styles.frequencyRailItem}>
              <a
                ref={(node) => {
                  linkRefs.current[index] = node;
                }}
                href={item.href}
                className={styles.frequencyRailLink}
                aria-current={item.current}
                data-chord={item.chord ? "true" : undefined}
                onMouseEnter={preview}
                onMouseLeave={onPreviewEnd}
                onFocus={preview}
                onBlur={onPreviewEnd}
              >
                <span className={styles.editionNote}>{item.number}{index > 0 && ` / ${channels[index - 1].note}`}</span>
                <span className={styles.frequencyRailLabel}>{item.label}</span>
                {index > 0 && <NoteTrace frequency={channels[index - 1].frequency} />}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
