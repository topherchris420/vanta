import enamels from "../lib/enamels";
import SoundString from "./SoundString";
import styles from "../styles/Home.module.css";

// Everything, in one view. Five strings at their true lengths, hung from the
// right, so the short ones leave a stair for the heading and the plate.
export default function WorkIndex({ channels, geometry, worksById, activeId, onPreview, onPreviewEnd }) {
  return (
    <div className={styles.workIndex}>
      <div className={styles.workIndexIntro}>
        <h2>Begin anywhere.</h2>
        <p>Five strings, each as long as its note. Pick one, or go straight to a piece by name.</p>
      </div>
      <div className={styles.workIndexPlate} data-plate="index" data-tilt="63" data-ring="1" aria-hidden="true" />
      <nav className={styles.workStrings} aria-label="Choose an instrument">
        {channels.map((channel) => {
          const { length, width } = geometry.byId[channel.id];
          const color = enamels[channel.id].ink;
          return (
            <div className={styles.workString} key={channel.id}
              style={{ "--length": length, "--enamel": color }}
              data-active={activeId === channel.id ? "true" : undefined}
              onMouseEnter={() => onPreview(channel.id)} onMouseLeave={onPreviewEnd}
              onFocus={() => onPreview(channel.id)} onBlur={onPreviewEnd}>
              <a className={styles.workStringName} href={`#signal-${channel.id}`} style={{ fontStretch: `${width}%` }}>
                {channel.title}
              </a>
              <SoundString length={1} frequency={channel.frequency} color={color} ringing={activeId === channel.id} />
              <p className={styles.workStringWorks}>
                {channel.works.map((id) => <a href={`#work-${id}`} key={id}>{worksById.get(id).title}</a>)}
              </p>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
