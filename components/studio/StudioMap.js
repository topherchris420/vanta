import { useEffect, useRef, useState } from "react";
import styles from "../../styles/Studio.module.css";

const labels = {
  writing: "Library", instruments: "Bench", worlds: "Simulation",
  music: "Recording", art: "Gallery", hall: "Hall", archive: "Archive",
};

// The map pauses the renderer. Take a single reading of the visitor's
// position, then use the same room bounds as the walker for each hit area.
export default function StudioMap({ layout, apiRef, zoneId, onGo, onClose, chordIds = [] }) {
  const dialog = useRef(null);
  const [preview, setPreview] = useState(null);
  const [pose] = useState(() => apiRef.current?.getPose());
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    node.querySelector('[aria-current="location"]')?.focus({ preventScroll: true });
    return () => node.close();
  }, []);

  // Close before React removes the node so the browser restores focus to
  // the opener. On navigation the destination can then take focus.
  function dismiss(id) {
    dialog.current.close();
    if (id) onGo(id);
    else onClose();
  }

  return (
    <dialog ref={dialog} className={styles.map} aria-labelledby="map-title"
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onKeyDown={event => {
        if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "m") {
          event.preventDefault();
          dismiss();
        }
      }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className={styles.mapBody}>
        <header>
          <h2 id="map-title">Choose a room</h2>
          <button type="button" onClick={() => dismiss()} aria-label="Close map">×</button>
        </header>
        <svg viewBox="-10.6 -9.6 21.2 19.2" className={styles.mapSvg} aria-hidden="true">
          {layout.zones.map(({ id, bounds: { x, z } }) => (
            <rect key={id} x={x[0]} y={z[0]} width={x[1] - x[0]} height={z[1] - z[0]}
              className={styles.mapZone} data-current={id === zoneId || undefined}
              data-chord={chordIds.includes(id) || undefined}
              data-preview={id === preview || undefined}
              onPointerEnter={() => setPreview(id)} onPointerLeave={() => setPreview(null)}
              onClick={() => dismiss(id)} />
          ))}
          {layout.walls.map((wall, index) => (
            <rect key={index} x={wall.x[0]} y={wall.z[0]} width={wall.x[1] - wall.x[0]}
              height={wall.z[1] - wall.z[0]} className={styles.mapWall} />
          ))}
          {layout.furniture.map(item => (
            <rect key={item.name} x={item.x[0]} y={item.z[0]} width={item.x[1] - item.x[0]}
              height={item.z[1] - item.z[0]} className={styles.mapFurniture} />
          ))}
          {layout.zones.map(({ id, bounds: { x, z } }) => (
            <text key={id} x={(x[0] + x[1]) / 2} y={(z[0] + z[1]) / 2} className={styles.mapLabel}>
              {labels[id]}
            </text>
          ))}
          {pose && (
            <path transform={`translate(${pose.x} ${pose.z}) rotate(${-pose.yaw * 180 / Math.PI})`}
              d="M0 -0.62 L0.38 0.38 L0 0.16 L-0.38 0.38 Z" className={styles.mapMarker} />
          )}
        </svg>
        <nav aria-label="Go to a room" className={styles.mapRooms}>
          {layout.zones.map(zone => (
            <button key={zone.id} type="button" onClick={() => dismiss(zone.id)}
              onPointerEnter={() => setPreview(zone.id)} onPointerLeave={() => setPreview(null)}
              onFocus={() => setPreview(zone.id)} onBlur={() => setPreview(null)}
              data-preview={zone.id === preview || undefined}
              aria-current={zone.id === zoneId ? "location" : undefined}>
              <span className={styles.mapNote}>{zone.note || "·"}</span>
              <span>{zone.name}</span>
              {zone.id === zoneId && <small>Here</small>}
            </button>
          ))}
          <button type="button" onClick={() => dismiss("window-seat")}
            onPointerEnter={() => setPreview("archive")} onPointerLeave={() => setPreview(null)}
            onFocus={() => setPreview("archive")} onBlur={() => setPreview(null)}>
            <span className={styles.mapNote} aria-hidden="true">∿</span>
            <span>Window seat</span>
          </button>
        </nav>
      </div>
    </dialog>
  );
}
