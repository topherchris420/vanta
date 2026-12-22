import { useRef } from "react";
import signalExperience from "../lib/signalExperience";
import enamels from "../lib/enamels";
import styles from "../styles/Home.module.css";

const { createFrequencyRailItems, resolveRailKeyIndex } = signalExperience;

// Where you are, as five strings at their true lengths. At the edge of a wide
// screen it reads like a small harp; on a phone it is a keyboard under the
// thumb. A held thread lights all of its strings at once.
export default function FrequencyRail({
  channels,
  geometry,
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
    const nextIndex = resolveRailKeyIndex({ key: event.key, index, count: items.length });
    if (nextIndex === null) return;
    event.preventDefault();
    linkRefs.current[nextIndex]?.focus();
  };

  return (
    <nav className={styles.rail} aria-label="Signal channels" aria-describedby="frequency-rail-hint">
      <p id="frequency-rail-hint" className={styles.visuallyHidden}>
        Use the arrow keys to tune between channels.
      </p>
      <ol onKeyDown={tune}>
        {items.map((item, index) => {
          const preview = () => onPreview(item.previewId);
          const string = geometry.byId[item.id];
          return (
            <li key={item.id}>
              <a
                ref={(node) => { linkRefs.current[index] = node; }}
                href={item.href}
                className={styles.railLink}
                style={string && { "--length": string.length, "--enamel": enamels[item.id].ink }}
                aria-current={item.current}
                data-chord={item.chord ? "true" : undefined}
                onMouseEnter={preview}
                onMouseLeave={onPreviewEnd}
                onFocus={preview}
                onBlur={onPreviewEnd}
              >
                <span className={styles.railLabel}>{string ? item.label : "Top"}</span>
                <span className={string ? styles.railString : styles.railTop} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
