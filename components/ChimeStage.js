import { useEffect, useRef, useState } from "react";
import signal from "../lib/signalExperience";
import enamels from "../lib/enamels";
import styles from "../styles/Home.module.css";

// Pixel sizes of the five renders, all cut from one image at one scale.
const SIZES = {
  writing: [146, 452],
  instruments: [252, 394],
  worlds: [254, 454],
  art: [242, 394],
  music: [210, 449],
};
const COUNTED = { 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight" };

// Five chimes, each on a thread as long as its string. Striking one gives the
// sand below its figure and offers that channel's works. With scripts off the
// same five chimes are links to their channels.
export default function ChimeStage({ channels, geometry, worksById, struckId, soundEnabled,
  soundAvailable, onEnable, onStrike, onRelease, coda, onChord, recordingPlaying }) {
  const keys = useRef([]);
  const [ready, setReady] = useState(false);
  const [strike, setStrike] = useState({ id: null, count: 0 });
  const selected = channels.find(({ id }) => id === struckId) ?? null;
  const voices = signal.createStrum(coda.frequencies).voices;
  useEffect(() => setReady(true), []);

  function play(channel) {
    setStrike(({ count }) => ({ id: channel.id, count: count + 1 }));
    onStrike(channel);
  }

  function playAll() {
    // Enabling audio already sounds the chord, in Home.
    if (soundEnabled) onChord(coda.frequencies);
    else onEnable();
    setStrike(({ count }) => ({ id: "all", count: count + 1 }));
    onRelease();
  }

  function move(event, index) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = signal.resolveRailKeyIndex({ key: event.key, index, count: channels.length });
    if (next === null) return;
    event.preventDefault();
    keys.current[next]?.focus();
  }

  const string = selected && geometry.byId[selected.id];

  return (
    <section className={styles.instrument} aria-label="Portfolio instruments">
      <div className={styles.chimes}>
        {channels.map((channel, index) => {
          const { length } = geometry.byId[channel.id];
          const [width, height] = SIZES[channel.id];
          const active = channel === selected;
          const struck = strike.id === channel.id || strike.id === "all";
          const delay = strike.id === "all"
            ? voices.find(({ frequency }) => frequency === channel.frequency)?.delay ?? 0 : 0;
          const content = (
            <>
              <span key={struck ? strike.count : 0} className={styles.pendant} aria-hidden="true"
                data-struck={struck || undefined} style={{ animationDelay: `${delay}s` }}>
                <span className={styles.thread} />
                <span className={styles.lantern} style={{
                  aspectRatio: `${width} / ${height}`,
                  "--span": width / 254,
                  backgroundImage: `url("/chimes/${channel.id}.webp")`,
                }} />
              </span>
              <span className={styles.chimeName}>
                <span className={styles.chimeNote}>{channel.note}</span>
                <span className={styles.chimeTitle}>{channel.title}</span>
              </span>
            </>
          );
          const look = {
            "--length": length,
            "--enamel": enamels[channel.id].ink,
          };
          const className = styles.chime;
          return ready ? (
            <button type="button" key={channel.id} className={className} style={look}
              ref={(node) => { keys.current[index] = node; }}
              data-hushed={selected && !active ? "true" : undefined}
              onKeyDown={(event) => move(event, index)} onClick={() => play(channel)}
              aria-pressed={active} aria-controls="chime-works">
              {content}
            </button>
          ) : (
            <a href={`#signal-${channel.id}`} key={channel.id} className={className} style={look}>{content}</a>
          );
        })}
      </div>
      <div className={styles.readout} id="chime-works" aria-live="polite" aria-atomic="true"
        style={selected ? { "--enamel": enamels[selected.id].ink } : undefined}>
        {selected ? (
          <>
            <p className={styles.readoutNote}>
              <a href={`#signal-${selected.id}`} style={{ fontStretch: `${string.width}%` }}>{selected.title}</a>
              <span>{selected.note} at {selected.frequency} Hz, drawn with {COUNTED[string.harmonic]} lobes</span>
            </p>
            <p className={styles.readoutWorks}>
              {selected.works.map((id) => (
                <a key={id} href={`#work-${id}`}>{worksById.get(id).title}</a>
              ))}
            </p>
          </>
        ) : (
          <p className={styles.readoutInvite}>Strike a chime. The sand takes its shape.</p>
        )}
      </div>
      <div className={styles.chimeActions}>
        {ready && soundAvailable && !recordingPlaying && (
          <button type="button" onClick={playAll}>{soundEnabled ? "Play the chord" : "Turn sound on"}</button>
        )}
        {!selected && <a href="#practice">Scroll to tune</a>}
        {selected && (
          <button type="button" onClick={() => { setStrike(({ count }) => ({ id: "all", count: count + 1 })); onRelease(); }}>
            Show all five
          </button>
        )}
      </div>
    </section>
  );
}
