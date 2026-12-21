import { useCallback, useEffect, useRef, useState } from "react";
import recording from "../../lib/studio/recording";
import hudText from "../../lib/titanic/hudText";
import styles from "../../styles/BoatDeck.module.css";
import { faces } from "./fonts";
import Lab from "./Lab";
import { Logbook, SurveyPanel } from "./Logbook";
import RunHud, { Brand, Primary, Secondary, useHud } from "./RunHud";

const { PASSAGES, TEXT, bestLine, nextPassage, passageLabel, readBest } = hudText;
const { MESSAGES, cannotDraw } = recording;

const KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
  "KeyE",
  "Space",
  "KeyQ",
  "Enter",
  "KeyR",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
]);

const formatMs = (ms) => (ms === null || ms === undefined ? "–" : `${ms.toFixed(ms < 10 ? 2 : 1)} ms`);

// The studio computer opens this page in a frame (components/studio/Desktop.js)
// and hears when it is ready, when the crossing has come home, when to close
// it, and when this browser cannot draw it.
const framed = () => window.parent !== window;
const tellStudio = (name) => {
  if (framed()) window.parent.postMessage(MESSAGES[name], window.location.origin);
};

// The browser's store, when it lets the page have one.
const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const PASSAGE_KEY = "vanta.titanic.passage";
const savedPassage = () => {
  try {
    const passage = storage()?.getItem(PASSAGE_KEY);
    return PASSAGES.includes(passage) ? passage : "clock";
  } catch {
    return "clock";
  }
};
const keepPassage = (passage) => {
  try {
    storage()?.setItem(PASSAGE_KEY, passage);
  } catch {
    // The passage lasts the visit.
  }
};

// The title (hud.gd's title): cross to 1912 in the chosen passage, or walk
// the deck freely.
function Title({ passage, best, onCross, onPassage, onLog, onWalk }) {
  const bestText = bestLine(best);
  return (
    <section className={styles.title} aria-label="A Name in October">
      <div className={styles.titleColumn}>
        <Brand text={TEXT.title.brand} />
        <p className={cx(styles.caps, styles.when)}>{TEXT.title.when}</p>
        <h1 className={styles.name}>
          {TEXT.title.name[0]}
          <br />
          {TEXT.title.name[1]}
        </h1>
        <span className={styles.rule} aria-hidden="true" />
        <p className={styles.lede}>
          {TEXT.title.lede[0]}
          <br />
          {TEXT.title.lede[1]}
        </p>
        <div className={styles.choices}>
          <Primary onClick={onCross}>{TEXT.title.begin}</Primary>
          <Secondary onClick={onPassage}>{passageLabel(passage)}</Secondary>
          <Secondary onClick={onLog}>{TEXT.title.log}</Secondary>
          <Secondary onClick={onWalk}>Walk the deck</Secondary>
        </div>
        {bestText && <p className={cx(styles.caps, styles.mist, styles.fine, styles.best)}>{bestText}</p>}
        <p className={styles.engine}>
          Drawn by vanta&rsquo;s own engine: light in physical units, bounced light computed as you go, and the stars where they stood that
          night. M turns the sound off, F shows frame times.
        </p>
      </div>
      <p className={styles.warning}>{TEXT.title.warning}</p>
    </section>
  );
}

const cx = (...names) => names.filter(Boolean).join(" ");

// The first-person boat deck: the title, the canvas, the crossing's screens
// (RunHud and Lab) or the free walk's prompts, the thumb pad on touch
// screens and a frame-time readout (F).
export default function BoatDeck() {
  const hostRef = useRef(null);
  const gameRef = useRef(null);
  const boarding = useRef(false);
  const padRef = useRef(null);
  const knobRef = useRef(null);
  const [game, setGame] = useState(null);
  const [kind, setKind] = useState("run");
  const [status, setStatus] = useState({ phase: "idle" });
  const [aboard, setAboard] = useState(false);
  const [readout, setReadout] = useState(null);
  const [showTimes, setShowTimes] = useState(false);
  const [story, setStory] = useState({ phase: "walk", give: 0, near: false });
  const [muted, setMuted] = useState(false);
  const [letter, setLetter] = useState("");
  const [passage, setPassage] = useState("clock");
  const [best, setBest] = useState(0);
  const [touch, setTouch] = useState(false);
  const [locked, setLocked] = useState(false);
  // The logbook and the ship survey, over the title or the lab.
  const [screen, setScreen] = useState(null);
  const logFrom = useRef("title");

  // Browsers let a page make sound only after a key or a touch: the first
  // one aboard starts the deck's sound.
  const hear = () => {
    gameRef.current?.listen()?.catch(() => {});
  };
  const toggleSound = () => {
    const current = gameRef.current;
    if (!current) return;
    hear();
    setMuted(current.mute(!current.muted));
  };

  // Aboard, to walk or to cross: the deck is built once for each, and a
  // crossing already built begins again.
  const board = useCallback(async (next, { passage: chosen, survey = false } = {}) => {
    setAboard(true);
    setKind(next);
    const current = gameRef.current;
    if (current && current.game === next) {
      if (survey) current.survey.open();
      else if (next === "run") current.begin({ passage: chosen });
      current.start();
      hostRef.current?.focus();
      return;
    }
    if (boarding.current) return;
    boarding.current = true;
    let started = false;
    const report = (next) => {
      setStatus(next);
      if (cannotDraw(next, started)) tellStudio("unsupported");
      if (next.phase === "ready") started = true;
    };
    if (current) {
      current.dispose();
      gameRef.current = null;
      setGame(null);
      setStatus({ phase: "idle" });
      setStory({ phase: "walk", give: 0, near: false });
      delete window.__boatDeck;
    }
    try {
      const { createBoatDeck, LETTER } = await import("../../lib/titanic/game.js");
      setLetter(LETTER);
      const forceWebgl = new URLSearchParams(window.location.search).get("engine") === "webgl";
      const made = await createBoatDeck({ host: hostRef.current, onStatus: report, onStory: setStory, forceWebgl, mode: next, passage: chosen ?? "clock" });
      gameRef.current = made;
      setGame(made);
      window.__boatDeck = made;
      if (survey) made.survey.open();
      made.start();
      hostRef.current?.focus();
    } catch (error) {
      report({ phase: "error", message: String(error?.message ?? error) });
    } finally {
      boarding.current = false;
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const saved = savedPassage();
    setPassage(saved);
    setBest(readBest(storage()));
    setTouch(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    if (params.has("aboard")) board("walk");
    else if (params.has("run")) {
      const asked = params.get("run");
      const chosen = PASSAGES.includes(asked) ? asked : saved;
      setPassage(chosen);
      board("run", { passage: chosen });
    }
    return () => {
      gameRef.current?.dispose();
      gameRef.current = null;
      delete window.__boatDeck;
    };
  }, [board]);

  useEffect(() => {
    tellStudio("ready");
  }, []);
  useEffect(() => {
    if (kind === "run" && story.phase === "return") tellStudio("returned");
  }, [kind, story.phase]);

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
    const lock = () => setLocked(document.pointerLockElement === host);
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("pointerlockchange", lock);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("pointerlockchange", lock);
    };
  }, [aboard]);

  // Screens that are read and clicked let the mouse go; the deck and the
  // lab take the keys back.
  useEffect(() => {
    const reading = kind === "run" ? story.phase !== "run" : story.phase === "letter" || story.phase === "end";
    if (reading && document.pointerLockElement) document.exitPointerLock?.();
    if (kind === "run" && (story.phase === "run" || story.phase === "return")) hostRef.current?.focus();
  }, [kind, story.phase]);

  useEffect(() => {
    if (!showTimes) return undefined;
    const id = setInterval(() => setReadout(gameRef.current?.timings() ?? null), 500);
    return () => clearInterval(id);
  }, [showTimes]);

  const crossing = aboard && kind === "run" && status.phase === "ready";
  const hud = useHud(crossing ? game : null);
  const phase = kind === "run" ? (hud?.phase ?? story.phase) : story.phase;

  const toTitle = () => {
    setScreen(null);
    gameRef.current?.stop();
    if (document.pointerLockElement) document.exitPointerLock?.();
    setBest(readBest(storage()));
    setAboard(false);
  };
  // The logbook from the title or the lab; the survey from the logbook, on
  // the crossing's deck (built for it if need be), and back.
  const openLog = (from) => {
    logFrom.current = from;
    setScreen("log");
  };
  const openSurvey = () => {
    hear();
    setScreen("survey");
    board("run", { passage, survey: true });
  };
  const closeSurvey = () => {
    gameRef.current?.survey.close();
    setScreen("log");
    if (logFrom.current === "title") {
      gameRef.current?.stop();
      setAboard(false);
    }
  };

  const cyclePassage = () => {
    const next = nextPassage(passage);
    setPassage(next);
    keepPassage(next);
  };

  const onKeyDown = (event) => {
    hear();
    if (event.code === "KeyM") {
      toggleSound();
      return;
    }
    if (event.code === "KeyF") {
      setShowTimes((value) => !value);
      return;
    }
    if (screen === "survey" && (event.code === "Escape" || event.code === "Backspace")) {
      event.preventDefault();
      closeSurvey();
      return;
    }
    if (event.code === "Escape" || event.code === "KeyP") {
      document.exitPointerLock?.();
      return;
    }
    if (event.code === "Enter" && (kind === "run" ? phase === "letter" : phase === "letter" || phase === "end")) {
      event.preventDefault();
      gameRef.current?.proceed();
      return;
    }
    if (!KEYS.has(event.code)) return;
    event.preventDefault();
    gameRef.current?.keyDown(event.code);
  };
  const onKeyUp = (event) => {
    if (KEYS.has(event.code)) gameRef.current?.keyUp(event.code);
  };

  // Looking: pointer lock on a mouse, a drag elsewhere. In the crossing a
  // click, once the mouse is held, is use.
  const drag = useRef(null);
  const clicking = useRef(false);
  const onPointerDown = (event) => {
    if (!aboard) return;
    hear();
    if (screen === "survey") {
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      hostRef.current.setPointerCapture?.(event.pointerId);
      return;
    }
    if (event.pointerType === "mouse") {
      if (kind === "run" && phase !== "run") return;
      if (kind === "run" && document.pointerLockElement === hostRef.current) {
        clicking.current = true;
        gameRef.current?.use(true);
        return;
      }
      const locking = hostRef.current.requestPointerLock?.();
      locking?.catch?.(() => {});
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
    if (screen === "survey") {
      gameRef.current?.survey.orbit(event.clientX - drag.current.x, event.clientY - drag.current.y);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    gameRef.current?.look(event.clientX - drag.current.x, event.clientY - drag.current.y, "touch");
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event) => {
    if (event.pointerType === "mouse" && clicking.current) {
      clicking.current = false;
      gameRef.current?.use(false);
    }
    if (event.pointerType !== "mouse") hear();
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
    hear();
    pad.current = null;
    if (knobRef.current) knobRef.current.style.transform = "";
    gameRef.current?.setMove(0, 0);
  };

  const loading = aboard && status.phase !== "ready" && status.phase !== "error";
  const ready = aboard && status.phase === "ready";
  const walking = ready && kind === "walk";
  // The studio link and the sound switch stay out of the brief's, the
  // letter's and the hymn's way; on the deck they sit at its foot.
  const crossingShown = aboard && kind === "run";
  const links = !crossingShown || ["walk", "run", "lost", "return"].includes(phase);
  const low = crossingShown && phase === "run";
  // The brief and the hymn have cinema bars, written at both ends.
  const barred = crossingShown && (phase === "brief" || phase === "hymn");

  return (
    <div className={cx(styles.frame, faces)}>
      <div
        ref={hostRef}
        className={styles.stage}
        tabIndex={0}
        data-deck=""
        aria-label={
          kind === "run"
            ? "The crossing. Walk with W, A, S and D or the arrow keys, hold Shift to sprint, look with the mouse, hold E to use, hold Space to brace, press Q for the signal, and press M to turn the sound off or on."
            : "The boat deck. Walk with W, A, S and D or the arrow keys, hold Shift to hurry, look with the mouse, and press M to turn the sound off or on."
        }
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => {
          if (screen === "survey") gameRef.current?.survey.zoom(event.deltaY < 0 ? 0.925 : 1.08);
        }}
        data-phase={status.phase}
        data-engine={status.mode ?? ""}
      />
      {!aboard && (
        <Title
          passage={passage}
          best={best}
          onCross={() => board("run", { passage })}
          onPassage={cyclePassage}
          onLog={() => openLog("title")}
          onWalk={() => board("walk")}
        />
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
      {ready && (kind === "walk" || phase === "run") && (
        <div
          ref={padRef}
          className={styles.pad}
          aria-hidden="true"
          onPointerDown={(event) => {
            hear();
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
      {crossing && (
        <>
          <RunHud
            hud={hud}
            game={game}
            touch={touch}
            locked={locked}
            letter={letter}
            onRewind={() => {
              hear();
              game.begin();
            }}
            onUntimed={() => {
              hear();
              setPassage("free");
              keepPassage("free");
              game.begin({ passage: "free" });
            }}
            onTitle={toTitle}
          />
          <Lab
            hud={hud}
            touch={touch}
            onChime={(i) => {
              hear();
              game.chime(i);
            }}
            onAgain={() => {
              hear();
              game.begin();
            }}
            onLog={() => openLog("lab")}
          />
          {screen === "survey" && (
            <SurveyPanel
              hud={hud}
              touch={touch}
              onStep={(n) => {
                hear();
                game.survey.step(n);
              }}
              onReset={() => game.survey.reset()}
              onDone={closeSurvey}
            />
          )}
        </>
      )}
      {screen === "log" && <Logbook onBack={() => setScreen(null)} onSurvey={openSurvey} />}
      {walking && story.phase === "walk" && story.near && (
        <div className={styles.prompt} role="status">
          <span className={styles.ring} style={{ "--give": story.give }} aria-hidden="true" />
          <span>Hold E to give John the letter</span>
          <button
            type="button"
            className={styles.give}
            onPointerDown={() => {
              hear();
              gameRef.current?.holdGive(true);
            }}
            onPointerUp={() => {
              hear();
              gameRef.current?.holdGive(false);
            }}
            onPointerCancel={() => gameRef.current?.holdGive(false)}
            onPointerLeave={() => gameRef.current?.holdGive(false)}
          >
            Hold to give the letter
          </button>
        </div>
      )}
      {walking && story.phase === "letter" && (
        <section className={styles.letter} aria-label="The letter">
          <p className={styles.paper}>{letter}</p>
          <button
            type="button"
            className={styles.board}
            onClick={() => {
              hear();
              gameRef.current?.proceed();
            }}
          >
            Watch him read it
          </button>
        </section>
      )}
      {walking && story.phase === "end" && (
        <section className={styles.ending} aria-label="The end of the hymn">
          <p>The band played on. The music is Lowell Mason&rsquo;s BETHANY.</p>
          <button
            type="button"
            className={styles.board}
            onClick={() => {
              hear();
              gameRef.current?.proceed();
            }}
          >
            Walk the deck
          </button>
        </section>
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
      {ready && links && (
        <button type="button" className={cx(styles.sound, low && styles.low)} aria-pressed={!muted} onClick={toggleSound}>
          {muted ? "Sound off" : "Sound on"}
        </button>
      )}
      {framed() ? (
        <button type="button" className={cx(styles.leave, styles.close, low && styles.low, barred && styles.barred)} onClick={() => tellStudio("close")}>
          Leave the game
        </button>
      ) : (
        links && (
          <a className={cx(styles.leave, low && styles.low)} href="/studio">
            Back to the studio
          </a>
        )
      )}
    </div>
  );
}
