import Head from "next/head";
import { useEffect, useRef, useState } from "react";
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

  function changeStep(next) {
    playAttempt.current++;
    if (audio.current) {
      audio.current.pause();
      audio.current.currentTime = 0;
    }
    setReady(false);
    setAudioOpened(false);
    setError(false);
    if (next === 0) setNotes(["", ""]);
    moveFocus.current = true;
    setStep(next);
  }

  return <>
    <Head>
      <title>The Second Hearing | Vanta</title>
      <link rel="canonical" href="https://mitpress.vercel.app/second-hearing" />
      <meta name="description" content="A seven-second listening piece about how a question shapes what you notice." />
    </Head>
    <main className={styles.page}>
      <nav aria-label="Experiment navigation"><a href="/#experiments">← Open experiments</a><a href="/studio">Studio</a></nav>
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
          <h2 id="hearing-stage" ref={heading} tabIndex={-1}>{passes[step]?.title ?? "The recording never changed."}</h2>
          {step < 2 ? <>
            <p>{passes[step].prompt}</p>
            <div className={styles.play}>
              <button type="button" onClick={play}>{audioOpened ? "Replay from the start" : "Play 7-second recording"}</button>
              <audio ref={audio} controls hidden={!audioOpened} preload="none" aria-label="Listening piece playback"
                onEnded={() => setReady(true)} />
            </div>
            {error && <p role="status">Audio couldn’t start. Try again, or use the written score below.</p>}
            <details key={step}>
              <summary>Read the score without sound</summary>
              <p>A low D hums underneath six soft notes: {study.SCORE.map(note => note.pitch).join(", ")}. The first three enter close together, followed by a gap. E and B♭ arrive, then the last D fades into the low tone.</p>
              <button type="button" onClick={() => setReady(true)}>Use the written score for this pass</button>
            </details>
            <label htmlFor="hearing-notes">What stood out? <span>(optional)</span></label>
            <textarea id="hearing-notes" rows={2} maxLength={280} value={notes[step]}
              placeholder="A note, a pause, a feeling…"
              onChange={event => {
                const value = event.target.value;
                setNotes(previous => previous.map((note, index) => index === step ? value : note));
              }} />
            <p className={styles.privacy}>Notes stay on this page. They aren’t sent or saved.</p>
            <p className={styles.privacy} role="status">{ready ? "Ready to continue." : "Finish the recording or use the written score to continue."}</p>
            <button type="button" className={styles.next} disabled={!ready} onClick={() => changeStep(step + 1)}>
              {step === 0 ? "Go to the second pass" : "See what changed"}
            </button>
          </> : <>
            <p>Both passes used the same seven-second recording. Only the question changed. You might have noticed something different, or heard it the same way both times.</p>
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
      </footer>
    </main>
  </>;
}
