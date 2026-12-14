import { useEffect, useRef, useState } from "react";
import styles from "../../../styles/SignalPatchboard.module.css";
import { ExternalLink } from "../Prose";

const STUDY = "https://dynamic-resonance-rooting.vercel.app/two-signals.html";
const MAP = "/studio/ontology/index.html?focus=Two%20Signals%2C%20Two%20Explanations";

function stopAudio(audio) {
  audio?.pause();
  if (audio) audio.currentTime = 0;
}

export default function SignalPatchboard({ soundEnabled }) {
  const [patched, setPatched] = useState(false);
  const [pulse, setPulse] = useState(0);
  const audioRef = useRef(null);

  useEffect(() => {
    if (!soundEnabled) stopAudio(audioRef.current);
  }, [soundEnabled]);
  useEffect(() => () => stopAudio(audioRef.current), []);

  function play() {
    setPulse((count) => count + 1);
    if (!soundEnabled) return;
    const audio = audioRef.current ?? new Audio("/studio/patch-answer.wav");
    audioRef.current = audio;
    stopAudio(audio);
    // The visible trace is the fallback if playback is blocked or unsupported.
    audio.play()?.catch(() => {});
  }

  function toggle(event) {
    if (!event.currentTarget.open) {
      stopAudio(audioRef.current);
      setPatched(false);
      setPulse(0);
    }
  }

  return (
    <details className={styles.discovery} onToggle={toggle}>
      <summary>The brass patchboard</summary>
      <div className={styles.board}>
        <svg className={styles.plate} viewBox="0 0 360 132" aria-hidden="true">
          <rect className={styles.face} x="2" y="2" width="356" height="128" rx="8" />
          <path className={styles.engraving} d="M14 21H346M14 111H346M180 15v12M180 105v12" />
          <path className={styles.guide} d="M72 64H288" />
          <path className={styles.cable} d={patched ? "M72 64 C96 64 115 105 180 105 S257 64 288 64" : "M72 64 C96 64 115 105 180 105 S233 91 248 91"} />
          <circle className={styles.jack} cx="72" cy="64" r="12" />
          <circle className={styles.jack} cx="288" cy="64" r="12" />
          <circle className={styles.socket} cx="72" cy="64" r="5" />
          <circle className={styles.socket} cx="288" cy="64" r="5" />
          {!patched && <path className={styles.plug} d="M242 91h17" />}
          {patched && <path key={pulse} className={styles.signal} pathLength="100" d="M72 64 C96 64 115 105 180 105 S257 64 288 64" />}
          <text x="72" y="42">01</text>
          <text x="288" y="42">02</text>
        </svg>
        <button type="button" aria-pressed={patched} onClick={() => {
          if (patched) {
            stopAudio(audioRef.current);
            setPatched(false);
          } else {
            setPatched(true);
            play();
          }
        }}>{patched ? "Unplug the lead" : "Plug in the lead"}</button>
        {patched && <button type="button" onClick={play}>{soundEnabled ? "Hear it again" : "Replay the pulse"}</button>}
      </div>
      <p className={styles.note} aria-live="polite">
        {patched
          ? "One pulse, then another. Did the first signal drive the second, or did something else drive them both?"
          : "A loose lead connects two sockets. See what happens when you close the circuit."}
      </p>
      {patched && (
        <div className={styles.reveal}>
          <p>The tones are a staged introduction, not a measurement. In the experiment, you can compare simulated signals under both explanations.</p>
          <ExternalLink href={STUDY}>Try Two Signals, Two Explanations</ExternalLink>
          <a href={MAP}>Follow the wire into the research map</a>
          {!soundEnabled && <p>Studio sound is off. The light shows the sequence.</p>}
        </div>
      )}
    </details>
  );
}
