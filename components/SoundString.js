import { useCallback, useEffect, useRef } from "react";
import model from "../lib/pluckedString";
import { prefersReducedMotion } from "../lib/runtimeCapabilities";
import styles from "../styles/Home.module.css";

const { displacement, isStill, pluckAmplitudes } = model;
const WIDTH = 1000;
const REST = `M0 20H${WIDTH}`;
const POINTS = 90;
// Middle C goes round about three times a second here instead of 262.
const SLOWED = 1 / 84;

// The only rule the page draws. It is as long as its note says it should be,
// and it moves when something crosses it. Decorative: the note itself is
// carried by the title above it and the controls that sound it.
export default function SoundString({ length, frequency, color, ringing = false, className = "" }) {
  const host = useRef(null);
  const path = useRef(null);
  const motion = useRef({ frame: 0, amplitudes: null, start: 0 });

  const pluck = useCallback((at, height) => {
    const state = motion.current;
    if (prefersReducedMotion() || !path.current) return;
    state.amplitudes = pluckAmplitudes(at, height);
    state.start = performance.now();
    if (state.frame) return;
    const draw = (now) => {
      const seconds = (now - state.start) / 1000;
      if (!path.current || document.hidden || isStill(seconds)) {
        path.current?.setAttribute("d", REST);
        host.current?.style.setProperty("--ring", "0");
        state.frame = 0;
        return;
      }
      let d = "";
      for (let i = 0; i <= POINTS; i += 1) {
        const x = i / POINTS;
        const y = 20 - displacement(state.amplitudes, x, seconds, frequency * SLOWED) * 16;
        d += `${i ? "L" : "M"}${(x * WIDTH).toFixed(0)} ${y.toFixed(2)}`;
      }
      path.current.setAttribute("d", d);
      host.current?.style.setProperty("--ring", Math.exp(-seconds * 1.1).toFixed(3));
      state.frame = window.requestAnimationFrame(draw);
    };
    state.frame = window.requestAnimationFrame(draw);
  }, [frequency]);

  useEffect(() => {
    if (ringing) pluck(0.22, 0.8);
  }, [ringing, pluck]);

  useEffect(() => () => window.cancelAnimationFrame(motion.current.frame), []);

  return (
    <span
      ref={host}
      className={`${styles.string} ${className}`.trim()}
      style={{ "--length": length, "--enamel": color }}
      data-ringing={ringing ? "true" : undefined}
      aria-hidden="true"
      onPointerEnter={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        pluck((event.clientX - box.left) / box.width, 1);
      }}
    >
      <svg viewBox={`0 0 ${WIDTH} 40`} preserveAspectRatio="none">
        <path ref={path} d={REST} vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
