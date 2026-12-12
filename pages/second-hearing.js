import { useEffect, useRef, useState } from "react";
import ExperimentHead from "../components/ExperimentHead";
import { ExperimentNav, ExperimentNext } from "../components/ExperimentFrame";
import study from "../lib/studio/secondHearing";
import styles from "../styles/SecondHearing.module.css";

const passes = [
  { title: "Where does it settle?", prompt: "Notice the first moment that feels like a place to rest." },
  { title: "What interrupts it?", prompt: "Notice the moment that most changes what you expect next." },
];

function Print({ step }) {
  return <svg className={styles.print} viewBox="0 0 440 320" aria-hidden="true">
    <defs>
      <pattern id="grain" width="7" height="7" patternUnits="userSpaceOnUse">
        <circle cx="1.4" cy="1.4" r=".7" fill="#443525" opacity=".22" />
      </pattern>
      <path id="flower" d="M0 0 C-86-72-20-146 0-41 C19-146 86-72 0 0 C101-51 131 36 37 16 C109 78 26 131 0 38 C-27 131-109 78-37 16 C-131 36-101-51 0 0Z" />
    </defs>
    <rect width="440" height="320" fill="#eaddbe" />
    <rect width="440" height="320" fill="url(#grain)" />
    <path d="M31 29H409V291H31Z M220 42V278 M45 160H395" fill="none" stroke="#725941" opacity=".42" />
    <circle cx="220" cy="160" r="120" fill="none" stroke="#725941" strokeDasharray="2 5" opacity=".7" />
    <use href="#flower" transform={step === 2 ? "translate(214 158) rotate(-11)" : "translate(220 160) rotate(-11)"} fill="#af3b58" opacity=".83" className={styles.ink} />
    {step === 2 && <use href="#flower" transform="translate(226 162) rotate(11)" fill="#3d6d8d" opacity=".83" className={styles.ink} />}
    <circle cx="220" cy="160" r="5" fill="#48392a" />
  </svg>;
}

export default function SecondHearing() {
  const [step, setStep] = useState(0);
  const [notes, setNotes] = useState(["", ""]);
  const [mode, setMode] = useState(null);
  const [ready, setReady] = useState(false);
  const [audioOpened, setAudioOpened] = useState(false);
  const [error, setError] = useState(false);
  const audio = useRef(null);
  const recording = useRef(null);
  const heading = useRef(null);
  const moveFocus = useRef(false);
  const playAttempt = useRef(0);

  useEffect(() => {
    function pause() { audio.current?.pause(); }
    function handleVisibility() { if (document.hidden) pause(); }
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", handleVisibility);
      playAttempt.current++;
      if (recording.current) URL.revokeObjectURL(recording.current);
      recording.current = null;
    };
  }, []);
  useEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    }
  }, [step]);

  async function play() {
    const player = audio.current;
    const attempt = ++playAttempt.current;
    setError(false);
    try {
      if (!recording.current) {
        recording.current = URL.createObjectURL(new Blob([study.createRecording()], { type: "audio/wav" }));
      }
      if (!player.hasAttribute("src")) player.src = recording.current;
      setAudioOpened(true);
      player.currentTime = 0;
      await player.play();
    } catch {
      if (playAttempt.current === attempt) setError(true);
    }
  }

  function stopPlayback() {
    playAttempt.current++;
    if (audio.current) {
      audio.current.pause();
      audio.current.currentTime = 0;
    }
    setAudioOpened(false);
    setError(false);
  }

  function chooseMode(next) {
    if (next === mode) return;
    stopPlayback();
    setMode(next);
  }

  function changeStep(next) {
    stopPlayback();
    setReady(false);
    if (next === 0) {
      setNotes(["", ""]);
      setMode(null);
    }
    moveFocus.current = true;
    setStep(next);
  }

  return <>
    <ExperimentHead href="/second-hearing" />
    <main className={styles.page}>
      <ExperimentNav href="/second-hearing" />
      <header className={styles.header}>
        <p className={styles.kicker}>VERS3DYNAMICS / A LISTENING PIECE</p>
        <h1>The Second Hearing</h1>
        <p>What changes when you listen with a different question?</p>
      </header>
      <div className={styles.spread}>
        <div className={styles.plate}>
          <Print step={step} />
          <span>{["01 / FIRST PASS", "02 / SECOND PASS", "03 / OVERPRINT"][step]}</span>
        </div>
        <section className={styles.card} aria-labelledby="hearing-stage">
          <h2 id="hearing-stage" ref={heading} tabIndex={-1}>{passes[step]?.title ?? "The phrase never changed."}</h2>
          {step < 2 ? <>
            <p>{passes[step].prompt}</p>
            <div className={styles.modes} role="group" aria-label="Ways to experience the piece">
              <button type="button" aria-pressed={mode === "sound"} onClick={() => chooseMode("sound")}>Listen to the recording</button>
              <button type="button" aria-pressed={mode === "score"} onClick={() => chooseMode("score")}>Read the written score</button>
            </div>
            {mode === "sound" && <div className={styles.play}>
              <button type="button" onClick={play}>{audioOpened ? "Replay from the start" : "Play 7-second recording"}</button>
              <audio ref={audio} controls hidden={!audioOpened} preload="none" aria-label="Listening piece playback"
                onEnded={() => setReady(true)} />
              {error && <p role="status">Audio couldn’t start. Try again or choose the written score.</p>}
            </div>}
            {mode === "score" && <div className={styles.score}>
              <h3>Six notes over a low D</h3>
              <p>Follow the notes in order. Notice the longer wait before the fourth note and how the last D returns to the first pitch. The low D continues underneath and fades at the end.</p>
              <ol className={styles.notesOnPaper} role="list" aria-label="Notes in time order">
                {study.SCORE.map(({ pitch, time }) => <li key={time}>
                  <strong>{pitch === "B♭4" ? <abbr title="B flat 4">B♭4</abbr> : pitch}</strong>
                  <span>{time.toFixed(2)} s</span>
                </li>)}
              </ol>
              <button type="button" onClick={() => setReady(true)}>Use the written score for this pass</button>
            </div>}
            <label htmlFor="hearing-notes">What stood out? <span>(optional)</span></label>
            <textarea id="hearing-notes" rows={2} maxLength={280} value={notes[step]}
              autoComplete="off" spellCheck={false} aria-describedby="hearing-notes-privacy"
              placeholder="A note, a pause, a feeling…"
              onChange={event => {
                const value = event.target.value;
                setNotes(previous => previous.map((note, index) => index === step ? value : note));
              }} />
            <p id="hearing-notes-privacy" className={styles.privacy}>Vanta doesn’t save or send your notes.</p>
            <p className={styles.privacy} role="status">{ready ? "Ready to continue." : mode === "sound" ? "Finish the recording to continue." : mode === "score" ? "Use the written score to continue." : "Choose sound or the written score to begin."}</p>
            <button type="button" className={styles.next} disabled={!ready} onClick={() => changeStep(step + 1)}>
              {step === 0 ? "Go to the second pass" : "See what changed"}
            </button>
          </> : <>
            <p>Both passes used the same six-note phrase. Neither the recording nor the written score changed. The question did. You might have noticed something different, or found the same thing twice.</p>
            {notes.some(Boolean) && <dl className={styles.notes}>
              <dt>First pass</dt><dd>{notes[0] || "No note"}</dd>
              <dt>Second pass</dt><dd>{notes[1] || "No note"}</dd>
            </dl>}
            <button type="button" onClick={() => changeStep(0)}>Start over</button>
          </>}
        </section>
      </div>
      <footer className={styles.footer}>
        <p>In the early 1300s, John of Morigny wrote about misreading some of his own visions. This piece borrows a question from that account: what changes when you revisit an experience with a different kind of attention? It’s a reflection, not a test of perception or a recreation of his practice.</p>
        <a href="https://esoteric.msu.edu/VolumeIII/pdf-folder/MorignyIntro.pdf#page=2">Read the editors’ introduction to John’s account (PDF)</a>
        <p>Continue in the Listening Room: <a href="/returning-note">The Returning Note</a>.</p>
      </footer>
      <ExperimentNext href="/second-hearing" />
    </main>
  </>;
}
