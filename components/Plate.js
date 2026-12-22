import { useEffect, useRef, useState } from "react";
import modes from "../lib/plate/modes";
import stage from "../lib/plate/stage";
import enamels from "../lib/enamels";
import { hasWebGL2, isMobileDevice, getSafePixelRatio } from "../lib/runtimeCapabilities";
import styles from "../styles/Home.module.css";

const { levelsFor } = modes;
const { blendSlots, brightness, placeLamps, pointOnPlate } = stage;

const STEP = 1 / 60;
const TURN = 0.055;
const SETTLE = 3.4;
const TUNING = 2.6;
// Seconds the sand takes to leave the chord's waves for the eye's scales, and
// how fast the eye opens and shuts.
const OPENING = 3.6;
const LID = 1.6;
// How far out of tune each wave arrives.
const DETUNED = [1.1, -0.8, 0.62, -0.46, 1.5];
// Each time frames run late the picture gives something up, and never asks for
// it back.
const QUALITY = [[1, 1], [0.62, 1], [0.45, 0.75], [0.3, 0.55]];

const ease = (t) => 1 - (1 - t) ** 4;
const clamp = (t) => Math.min(1, Math.max(0, t));

// One canvas behind the whole page. It draws a plate of sand into the slots the
// layout leaves for it, in the figure of whichever channels are sounding, and
// sleeps whenever there is nothing new to see.
export default function Plate({ ids, harmonics, sounding }) {
  const canvasRef = useRef(null);
  const apiRef = useRef(null);
  const soundingRef = useRef(sounding);
  // Null until the plate is either drawn or known to be impossible.
  const [live, setLive] = useState(null);
  const key = sounding.join(" ");

  useEffect(() => {
    soundingRef.current = sounding;
    apiRef.current?.retune();
    // The list is rebuilt each render; its contents are what matter.
  }, [key]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (!hasWebGL2()) {
      setLive(false);
      return undefined;
    }
    let disposed = false;
    let cleanUp = () => {};

    const begin = async () => {
      const { createPlateRenderer } = await import("../lib/plate/renderer");
      if (disposed) return;
      const mobile = isMobileDevice();
      const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
      const cores = navigator.hardwareConcurrency || 4;
      const plate = createPlateRenderer(canvas, {
        harmonics,
        enamels: ids.map((id) => enamels[id].lamp),
        grains: mobile ? 72000 : cores >= 8 ? 262144 : 160000,
      });

      const slots = () => Array.from(document.querySelectorAll("main [data-plate]"), (node) => {
        const box = node.getBoundingClientRect();
        return {
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
          radius: box.width / 2,
          tilt: (Number(node.dataset.tilt) || 0) * (Math.PI / 180),
          ring: Number(node.dataset.ring) || 0,
          spin: node.dataset.spin ? 1 : 0,
        };
      }).filter(({ radius }) => radius > 0);

      const lamps = new Float32Array(15);
      const lit = new Float32Array(5);
      const solo = new Float32Array(5);
      let pose = blendSlots(slots(), window.innerHeight);
      let quality = 0;
      let frame = 0;
      let last = 0;
      let owed = 0;
      let turn = 0;
      let kick = 0;
      let struckAt = -10;
      let clock = 0;
      let busyUntil = 0;
      let late = 0;
      let counted = 0;
      let press = 0;
      let eye = 0;
      let finger = null;
      const opening = pose.light > 0.5 && !quiet.matches && window.scrollY < window.innerHeight * 0.4;

      const target = () => levelsFor(ids, soundingRef.current);
      // All five notes together open the eye.
      const whole = () => ids.every((id) => soundingRef.current.includes(id));
      const resize = () => {
        const [, scale] = QUALITY[quality];
        plate.resize(window.innerWidth, window.innerHeight, getSafePixelRatio(window.devicePixelRatio, mobile) * scale);
      };

      const setLight = (amount) => {
        const on = new Set(soundingRef.current);
        const level = brightness(on.size);
        ids.forEach((id, i) => {
          const raised = opening ? clamp((clock - 0.12 * i) / 0.9) : 1;
          const wanted = on.has(id) ? level * raised : 0;
          lit[i] += (wanted - lit[i]) * amount;
          solo[i] += ((on.size === 1 && on.has(id) ? 1 : 0) - solo[i]) * amount;
        });
        placeLamps(lamps, { ring: pose.ring, solo });
      };

      const show = () => {
        // A canvas with nothing on it should not cost the compositor anything.
        canvas.style.visibility = pose.light > 0.004 ? "visible" : "hidden";
        if (pose.light <= 0.004) return;
        const since = clock - struckAt;
        const hop = kick > 0.01 ? Math.abs(Math.sin(since * 8)) * Math.exp(-since * 3.2) * 0.7 : 0;
        plate.draw({ ...pose, turn, lamps, lit, hop, aperture: 0.004 + 0.018 * Math.sin(pose.tilt) });
      };

      // Reduced motion: the figure is found out of sight and shown once.
      const settleAtOnce = () => {
        plate.levels.set(target());
        plate.phases.fill(0);
        eye = whole() ? 1 : 0;
        plate.setEye(eye);
        for (let i = 0; i < 40; i += 1) plate.step({ kick: 0.5 });
        for (let i = 0; i < 260; i += 1) plate.step();
        setLight(1);
        show();
      };

      const loop = (now) => {
        frame = 0;
        if (document.hidden) return;
        const elapsed = last ? Math.min((now - last) / 1000, 0.1) : STEP;
        // Watch the time between frames only while frames follow one another.
        if (last && elapsed < 0.1) {
          late += elapsed;
          counted += 1;
          if (counted === 50) {
            if (late / counted > 0.024 && quality < QUALITY.length - 1) {
              quality += 1;
              plate.setShare(QUALITY[quality][0]);
              resize();
            }
            late = 0;
            counted = 0;
          }
        }
        last = now;
        clock += elapsed;
        pose = blendSlots(slots(), window.innerHeight);
        const busy = clock < busyUntil;

        if (busy) {
          const wanted = target();
          const amount = 1 - Math.exp(-elapsed * 6);
          wanted.forEach((level, i) => { plate.levels[i] += (level - plate.levels[i]) * amount; });
          const away = opening ? 1 - ease(clamp(clock / TUNING)) : 0;
          DETUNED.forEach((offset, i) => { plate.phases[i] = offset * away; });
          const open = whole() && !(opening && clock < TUNING) ? 1 : 0;
          eye += Math.max(-elapsed * LID * 2, Math.min(elapsed * LID, open - eye));
          plate.setEye(ease(eye) * eye);
          owed = Math.min(owed + elapsed, STEP * 3);
          while (owed >= STEP) {
            plate.step({ kick, finger: finger && { ...finger, press } });
            kick *= 0.94;
            press *= 0.86;
            owed -= STEP;
          }
        }
        setLight(1 - Math.exp(-elapsed * 5));
        const turning = pose.spin > 0 && !mobile;
        if (turning || busy) turn += elapsed * TURN * pose.spin;
        show();
        if (busy || (turning && pose.light > 0.01)) frame = window.requestAnimationFrame(loop);
        else last = 0;
      };

      const wake = (seconds = 0) => {
        busyUntil = Math.max(busyUntil, clock + seconds);
        if (!frame && !document.hidden) frame = window.requestAnimationFrame(loop);
      };
      const redraw = () => {
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          pose = blendSlots(slots(), window.innerHeight);
          setLight(1);
          show();
        });
      };

      const retune = () => {
        if (quiet.matches) return settleAtOnce();
        kick = Math.max(kick, 0.42);
        struckAt = clock;
        return wake(whole() ? OPENING : SETTLE);
      };
      const onScroll = () => (quiet.matches ? redraw() : wake(0));
      const onResize = () => { resize(); onScroll(); };
      const onVisible = () => { last = 0; if (!document.hidden) onScroll(); };
      const onPointer = (event) => {
        if (quiet.matches || pose.light < 0.3) return;
        const at = pointOnPlate(event.clientX, event.clientY, pose, turn);
        if (!at) { finger = null; return; }
        const speed = Math.hypot(event.movementX || 0, event.movementY || 0);
        press = Math.min(1, press + (event.type === "pointerdown" ? 1 : speed * 0.02));
        finger = at;
        wake(2.2);
      };
      const onLost = (event) => {
        event.preventDefault();
        window.cancelAnimationFrame(frame);
        apiRef.current = null;
        setLive(false);
      };

      resize();
      if (quiet.matches) settleAtOnce();
      else {
        plate.levels.set(target());
        if (!opening) {
          eye = whole() ? 1 : 0;
          plate.setEye(eye);
          for (let i = 0; i < 240; i += 1) plate.step();
        }
        wake(opening ? TUNING + OPENING : 0.6);
      }
      apiRef.current = { retune };
      setLive(true);

      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onResize, { passive: true });
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onPointer, { passive: true });
      document.addEventListener("visibilitychange", onVisible);
      quiet.addEventListener("change", retune);
      canvas.addEventListener("webglcontextlost", onLost);

      cleanUp = () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("pointermove", onPointer);
        window.removeEventListener("pointerdown", onPointer);
        document.removeEventListener("visibilitychange", onVisible);
        quiet.removeEventListener("change", retune);
        canvas.removeEventListener("webglcontextlost", onLost);
        apiRef.current = null;
        plate.dispose();
      };
    };

    begin().catch((error) => {
      if (disposed) return;
      console.warn("The plate could not be drawn, so its still stands in.", error);
      setLive(false);
    });
    return () => {
      disposed = true;
      cleanUp();
    };
  }, []);

  // Where the sand cannot be drawn, the hero shows a still of it.
  useEffect(() => {
    if (live === null) return undefined;
    document.documentElement.dataset.sand = live ? "live" : "still";
    return () => { delete document.documentElement.dataset.sand; };
  }, [live]);

  return <canvas ref={canvasRef} className={styles.plate} data-live={live ? "true" : "false"} aria-hidden="true" />;
}
