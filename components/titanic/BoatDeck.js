import { useCallback, useEffect, useRef, useState } from "react";
import styles from "../../styles/BoatDeck.module.css";

const KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"]);

const formatMs = (ms) => (ms === null || ms === undefined ? "–" : `${ms.toFixed(ms < 10 ? 2 : 1)} ms`);

// The first-person boat deck: the canvas, the threshold before it, the thumb
// pad on touch screens and a frame-time readout (F).
export default function BoatDeck() {
  const hostRef = useRef(null);
  const gameRef = useRef(null);
  const padRef = useRef(null);
  const knobRef = useRef(null);
  const [status, setStatus] = useState({ phase: "idle" });
  const [aboard, setAboard] = useState(false);
  const [readout, setReadout] = useState(null);
  const [showTimes, setShowTimes] = useState(false);

  const board = useCallback(async () => {
    setAboard(true);
    if (gameRef.current) {
      gameRef.current.start();
      return;
    }
    try {
      const { createBoatDeck } = await import("../../lib/titanic/game.js");
      const forceWebgl = new URLSearchParams(window.location.search).get("engine") === "webgl";
      const game = await createBoatDeck({ host: hostRef.current, onStatus: setStatus, forceWebgl });
      gameRef.current = game;
      window.__boatDeck = game;
      game.start();
      hostRef.current?.focus();
    } catch (error) {
      setStatus({ phase: "error", message: String(error?.message ?? error) });
    }
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("aboard")) board();
    return () => {
      gameRef.current?.dispose();
      gameRef.current = null;
      delete window.__boatDeck;
    };
  }, [board]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const observer = new ResizeObserver(() => gameRef.current?.resize());
    observer.observe(host);
    const hidden = () => {
      if (!gameRef.current) return;
      if (document.hidden) gameRef.current.stop();
      else if (aboard) gameRef.current.start();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [aboard]);

  useEffect(() => {
    if (!showTimes) return undefined;
    const id = setInterval(() => setReadout(gameRef.current?.timings() ?? null), 500);
    return () => clearInterval(id);
  }, [showTimes]);

  const onKeyDown = (event) => {
    if (event.code === "KeyF") {
      setShowTimes((value) => !value);
      return;
    }
    if (event.code === "Escape") {
      document.exitPointerLock?.();
      return;
    }
    if (!KEYS.has(event.code)) return;
    event.preventDefault();
    gameRef.current?.keyDown(event.code);
  };
  const onKeyUp = (event) => {
    if (KEYS.has(event.code)) gameRef.current?.keyUp(event.code);
  };

  // Looking: pointer lock on a mouse, a drag elsewhere.
  const drag = useRef(null);
  const onPointerDown = (event) => {
    if (!aboard) return;
    if (event.pointerType === "mouse") {
      hostRef.current.requestPointerLock?.();
      return;
    }
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event) => {
    if (document.pointerLockElement === hostRef.current) {
      gameRef.current?.look(event.movementX, event.movementY, "mouse");
      return;
    }
    if (drag.current?.id !== event.pointerId) return;
    gameRef.current?.look(event.clientX - drag.current.x, event.clientY - drag.current.y, "touch");
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
  };

  const pad = useRef(null);
  const padMove = (event) => {
    const bounds = padRef.current.getBoundingClientRect();
    const radius = bounds.width / 2;
    let dx = event.clientX - (bounds.left + radius);
    let dy = event.clientY - (bounds.top + radius);
    const distance = Math.hypot(dx, dy);
    if (distance > radius) {
      dx = (dx / distance) * radius;
      dy = (dy / distance) * radius;
    }
    knobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    gameRef.current?.setMove(dx / radius, -dy / radius);
  };
  const padEnd = () => {
    pad.current = null;
    if (knobRef.current) knobRef.current.style.transform = "";
    gameRef.current?.setMove(0, 0);
  };

  const loading = aboard && status.phase !== "ready" && status.phase !== "error";

  return (
    <div className={styles.frame}>
      <div
        ref={hostRef}
        className={styles.stage}
        tabIndex={0}
        aria-label="The boat deck. Walk with W, A, S and D or the arrow keys, hold Shift to hurry, and look with the mouse."
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-phase={status.phase}
        data-engine={status.mode ?? ""}
      />
      {!aboard && (
        <section className={styles.threshold}>
          <p className={styles.kicker}>A Name in October · 14 April 1912 · 11:40 p.m.</p>
          <h1>The Boat Deck</h1>
          <p>
            The North Atlantic is flat calm and moonless. Walk the boat deck of the RMS <i>Titanic</i> by the light of its own lamps,
            drawn by vanta&rsquo;s own engine: light in physical units, bounced light computed as you walk, and the stars where they stood
            that night.
          </p>
          <button type="button" className={styles.board} onClick={board}>
            Step onto the deck
          </button>
          <p className={styles.small}>
            Walk with W A S D or the arrows, Shift to hurry, look with the mouse. On a touch screen, walk with the pad and drag to look. F shows frame times.
            The full story plays at the <a href="/studio">studio</a> computer.
          </p>
        </section>
      )}
      {loading && (
        <p className={styles.loading} role="status">
          {status.phase === "engine" ? "Preparing the engine…" : `Bringing the ship in… ${Math.round((status.progress ?? 0) * 100)}%`}
        </p>
      )}
      {status.phase === "fallback" && (
        <p className={styles.notice} role="status">
          This browser has no WebGPU, so you are seeing a plainer WebGL picture without the computed light.
        </p>
      )}
      {status.phase === "error" && (
        <p className={styles.notice} role="alert">
          The deck could not be drawn here: {status.message}
        </p>
      )}
      {aboard && status.phase === "ready" && (
        <div
          ref={padRef}
          className={styles.pad}
          aria-hidden="true"
          onPointerDown={(event) => {
            pad.current = event.pointerId;
            padRef.current.setPointerCapture(event.pointerId);
            padMove(event);
          }}
          onPointerMove={(event) => {
            if (pad.current === event.pointerId) padMove(event);
          }}
          onPointerUp={padEnd}
          onPointerCancel={padEnd}
        >
          <span ref={knobRef} className={styles.knob} />
        </div>
      )}
      {showTimes && readout && (
        <dl className={styles.times} aria-live="off">
          <dt>Engine</dt>
          <dd>{readout.mode === "obscura" ? "Obscura (WebGPU)" : "WebGL"}</dd>
          <dt>Frame, median</dt>
          <dd>{formatMs(readout.median)}</dd>
          <dt>Frame, 95th percentile</dt>
          <dd>{formatMs(readout.p95)}</dd>
          {readout.gpu &&
            Object.entries(readout.gpu)
              .filter(([, ms]) => ms > 0.05)
              .map(([label, ms]) => (
                <div key={label} className={styles.row}>
                  <dt>GPU {label}</dt>
                  <dd>{formatMs(ms)}</dd>
                </div>
              ))}
        </dl>
      )}
      <a className={styles.leave} href="/studio">
        Back to the studio
      </a>
    </div>
  );
}
