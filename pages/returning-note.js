import Head from "next/head";
import { useEffect, useRef, useState } from "react";
import ShareTags from "../components/ShareTags";
import study from "../lib/studio/returningNote";
import styles from "../styles/ReturningNote.module.css";

const LABELS = ["The opening", "First return", "Second return"];
const INSTRUCTIONS = [
  "Hear the opening by itself. Imagine the next note.",
  "Hear the opening with an ending, then hear the opening again on its own. Listen for what you expect next.",
  "The opening gets a different ending this time. When the opening comes back, notice whether your expectation changes.",
];

function Strip({ notes, label, hiddenTail = false }) {
  return <div className={styles.strip}>
    <h3>{label}</h3>
    <ol aria-label={label}>
      {notes.map((note, index) => <li key={index}>{study.pitchName(note)}</li>)}
      {hiddenTail && <li aria-label="No next note">?</li>}
    </ol>
  </div>;
}

export default function ReturningNote() {
  const [pass, setPass] = useState(0);
  const [mode, setMode] = useState(null);
  const [order, setOrder] = useState(null);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [heard, setHeard] = useState(false);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState(false);
  const player = useRef(null);
  const urls = useRef(new Map());
  const playId = useRef(0);
  const moveFocus = useRef(false);
  const title = useRef(null);
  const done = pass === 3;
  const ending = pass === 0 || done ? null : order?.[pass - 1];

  useEffect(() => {
    const instance = player.current;
    const cache = urls.current;
    const quiet = () => instance?.pause();
    const visibility = () => { if (document.hidden) quiet(); };
    window.addEventListener("pagehide", quiet);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      quiet();
      playId.current++;
      window.removeEventListener("pagehide", quiet);
      document.removeEventListener("visibilitychange", visibility);
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  useEffect(() => {
    if (moveFocus.current) {
      title.current?.focus();
      moveFocus.current = false;
    }
  }, [pass]);

  function silence() {
    playId.current++;
    player.current?.pause();
    player.current?.removeAttribute("src");
    player.current?.load();
    setOpened(false);
    setError(false);
    setHeard(false);
  }

  function next() {
    silence();
    if (pass === 0) setOrder(study.endingOrder());
    moveFocus.current = true;
    setPass(pass + 1);
  }

  function reset() {
    silence();
    setAnswers(["", "", ""]);
    setMode(null);
    setOrder(null);
    moveFocus.current = true;
    setPass(0);
  }

  async function play() {
    const id = ++playId.current;
    const audio = player.current;
    setError(false);
    try {
      if (!urls.current.has(ending)) {
        urls.current.set(ending, URL.createObjectURL(new Blob([study.createRecording(ending)], { type: "audio/wav" })));
      }
      const url = urls.current.get(ending);
      if (audio.getAttribute("src") !== url) audio.src = url;
      audio.currentTime = 0;
      setOpened(true);
      await audio.play();
    } catch {
      if (playId.current === id) setError(true);
    }
  }

  return <>
    <Head><title>The Returning Note | Vanta</title></Head>
    <ShareTags path="/returning-note" title="The Returning Note" description="A short R.A.I.N. Lab listening study: can a new ending change what you expect from the same opening?" />
    <main className={styles.page}>
      <nav className={styles.nav} aria-label="Listening room">
        <a href="/second-hearing">← The Second Hearing</a>
        <a href="/studio">Vanta Studio</a>
      </nav>
      <header className={styles.header}>
        <p className={styles.kicker}>CRRU / LISTENING ROOM</p>
        <h1>The Returning Note</h1>
        <p>Can an ending change what you hear in the opening?</p>
      </header>

      <section className={styles.card} aria-labelledby="note-pass">
        <p className={styles.kicker}>{done ? "THE REVEAL" : `PASS 0${pass + 1} / 03`}</p>
        <h2 id="note-pass" tabIndex={-1} ref={title}>{done ? "The opening stayed the same." : LABELS[pass]}</h2>
        <audio ref={player} controls hidden={!opened} preload="none" aria-label="Listening playback" onEnded={() => setHeard(true)} />
        {done ? <>
          <p>Each ending was followed by the exact opening you heard in the first pass. The endings used different pitches, but the rhythm, instrument and playback level stayed fixed.</p>
          <dl className={styles.responses}>
            {LABELS.map((label, index) => <div key={label}>
              <dt>{label}</dt>
              <dd>{index > 0 && <span>{order[index - 1] === "down" ? "Ending moved down" : "Ending moved up"}. </span>}
                <strong>{study.CHOICES[answers[index]] || "No response"}</strong></dd>
            </div>)}
          </dl>
          <p>Did you expect something different after either ending? It’s fine if you didn’t. This is a listening exercise, not a result about how people hear.</p>
          <details>
            <summary>Compare the scores</summary>
            <Strip notes={study.OPENING} label="Unchanged opening" />
            {order.map((key, index) => <Strip key={key} notes={study.ENDINGS[key]} label={index === 0 ? "First ending" : "Second ending"} />)}
          </details>
          <button type="button" onClick={reset}>Start again</button>
        </> : <>
          <p>{INSTRUCTIONS[pass]}</p>
          <div className={styles.controls} role="group" aria-label="How to follow the piece">
            {["sound", "score"].map((kind) => <button type="button" key={kind} aria-pressed={mode === kind} onClick={() => {
              if (mode !== kind) { silence(); setMode(kind); }
            }}>{kind === "sound" ? "Listen" : "Read the score"}</button>)}
          </div>
          {mode === "sound" && <>
            <button type="button" className={styles.play} onClick={play}>{opened ? "Replay from the start" : `Play ${pass === 0 ? "2" : "6"} seconds`}</button>
            {error && <p role="status">Playback couldn’t start. Try again or use the written score.</p>}
          </>}
          {mode === "score" && <>
            <Strip notes={study.OPENING} label="Opening" hiddenTail={!ending} />
            {ending && <>
              <Strip notes={study.ENDINGS[ending]} label="Ending" />
              <Strip notes={study.OPENING} label="Opening again" hiddenTail />
            </>}
          </>}
          {(mode === "score" || (mode === "sound" && heard)) && <>
            <fieldset>
              <legend>Would you expect the next note to go up or down? <small>(optional)</small></legend>
              <div className={styles.choices}>
                {Object.entries(study.CHOICES).map(([key, label]) => <label key={key}>
                  <input type="radio" name="expectation" value={key} checked={answers[pass] === key}
                    onChange={() => setAnswers((previous) => previous.map((value, index) => index === pass ? key : value))} />
                  {label}
                </label>)}
              </div>
            </fieldset>
            <p className={styles.privacy}>Your choices stay on this page. They aren’t saved or submitted.</p>
            <button type="button" className={styles.primary} onClick={next}>{pass === 2 ? "See what changed" : "Continue"}</button>
          </>}
          {mode === "sound" && !heard && <p className={styles.privacy} role="status">Finish the clip to continue, or switch to the score.</p>}
          <noscript><p>The guided comparison needs JavaScript. The companion piece is linked above.</p></noscript>
        </>}
      </section>
      <footer className={styles.footer}>
        <p>Cybernetic Resonance Research Unit · Vers3Dynamics · 2026</p>
        <p>In the margin: the historical CCRU’s <a href="https://www.ccru.net/archive/burroughs.htm">Lemurian Time War</a> is a literary influence. This piece works with musical expectation, not changes to physical time.</p>
      </footer>
    </main>
  </>;
}
