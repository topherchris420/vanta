import { useEffect, useState } from "react";
import styles from "../styles/ChimeStage.module.css";

// Each slice is one pendant in the same orthographic render. Keep the material
// with the channel even when the curator changes the order of the five notes.
const finishes = {
  writing: [0, "#66e2ba"],
  instruments: [1, "#ff865b"],
  worlds: [2, "#ffe3ab"],
  art: [3, "#80caff"],
  music: [4, "#f7bc56"],
};

function Resonance({ channel }) {
  // One hundredth of a second across the plate, with a tapered envelope.
  const trace = Array.from({ length: 241 }, (_, i) => {
    const t = i / 240;
    const y = Math.sin(t * Math.PI) * Math.sin(2 * Math.PI * channel.frequency * t / 100);
    return (i ? "L" : "M") + i + " " + (50 - 32 * y).toFixed(2);
  }).join(" ");
  return (
    <svg className={styles.trace} viewBox="0 0 240 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={trace} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function ChimeStage({ channels, worksById, soundEnabled, soundAvailable,
  onEnable, onStrike, children, className }) {
  const [archive, setArchive] = useState(false);
  const [ready, setReady] = useState(false);
  const [strike, setStrike] = useState({ channel: null, count: 0 });
  const selected = strike.channel;
  useEffect(() => setReady(true), []);

  function play(channel) {
    setStrike(previous => ({ channel, count: previous.count + 1 }));
    onStrike(channel);
  }

  return (
    <section className={className + " " + styles.stage} aria-label="Portfolio instruments">
      <div className={styles.toolbar}>
        {ready ? (
          <div role="group" aria-label="Choose a view">
            <button type="button" aria-pressed={!archive} onClick={() => setArchive(false)}>Chimes</button>
            <button type="button" aria-pressed={archive} onClick={() => setArchive(true)}>Archive</button>
          </div>
        ) : <a href="/research">Research atlas ↗</a>}
        <span>{archive ? "Event Horizon" : "Deus sive Natura"}</span>
      </div>
      {archive ? <div className={styles.archive}>{children}</div> : (
        <div className={styles.instrument} style={{ "--tone": selected ? finishes[selected.id][1] : "#ffe3ab" }}>
          <div className={styles.keys}>
            {selected && <Resonance key={strike.count} channel={selected} />}
            {channels.map(channel => {
              const [slot, color] = finishes[channel.id];
              const active = channel === selected;
              const content = (
                <>
                  <span aria-hidden="true" className={styles.wire}>
                    <span key={active ? strike.count : 0} className={styles.pendant}
                      style={{ backgroundPosition: (slot * 25) + "% top" }} />
                  </span>
                  <span className={styles.pitch}>{channel.note}</span>
                  <span className={styles.label}>{channel.title}</span>
                </>
              );
              return ready ? (
                <button type="button" key={channel.id} className={styles.key} style={{ "--glow": color }}
                  onClick={() => play(channel)} aria-pressed={active} aria-controls="chime-works">
                  {content}
                </button>
              ) : (
                <a key={channel.id} href={"#signal-" + channel.id} className={styles.key}>{content}</a>
              );
            })}
          </div>
          <div className={styles.readout} id="chime-works" aria-live="polite" aria-atomic="true">
            {selected ? (
              <>
                <div className={styles.reading}>
                  <a href={"#signal-" + selected.id}>{selected.title} ↓</a>
                  <span>{selected.note} · {selected.frequency} Hz</span>
                </div>
                <div className={styles.links}>
                  {selected.works.map(id => (
                    <a key={id} href={"#work-" + id}>{worksById.get(id).title}</a>
                  ))}
                </div>
              </>
            ) : (
              <p className={styles.invitation}>
                Choose a chime to find a piece.
              </p>
            )}
          </div>
          <div className={styles.foot}>
            {ready && soundAvailable && !soundEnabled
              ? <button type="button" onClick={onEnable}>Turn sound on</button>
              : <span>{soundEnabled ? "Sound on" : "Silent"}</span>}
            <a href="#experiments">Open experiments ↓</a>
          </div>
        </div>
      )}
    </section>
  );
}
