import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";
import ShareTags from "../components/ShareTags";
import plate from "../lib/studio/heldNote";
import styles from "../styles/HeldNote.module.css";

const TITLE = "The Held Note";
const DESCRIPTION = "Strike a note, let it leave a trace, then hear the next note with and without it. Take either impression home.";

export default function HeldNote() {
  const [edition, setEdition] = useState("seed");
  const [compared, setCompared] = useState(false);
  const [notice, setNotice] = useState("");
  const audio = useRef(null);
  const urls = useRef(new Map());
  const attempt = useRef(0);
  const art = useMemo(() => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(plate.printSvg(edition)), [edition]);

  function stop() {
    attempt.current++;
    const player = audio.current;
    if (player) {
      player.pause();
      if (player.readyState > 0) player.currentTime = 0;
    }
  }

  useEffect(() => {
    const player = audio.current;
    const recordings = urls.current;
    const quiet = () => { attempt.current++; player?.pause(); };
    const visibility = () => { if (document.hidden) quiet(); };
    window.addEventListener("pagehide", quiet);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      quiet();
      window.removeEventListener("pagehide", quiet);
      document.removeEventListener("visibilitychange", visibility);
      recordings.forEach(url => URL.revokeObjectURL(url));
      recordings.clear();
    };
  }, []);

  function recordingUrl(key) {
    if (!urls.current.has(key)) {
      urls.current.set(key, URL.createObjectURL(new Blob([plate.recording(key)], { type: "audio/wav" })));
    }
    return urls.current.get(key);
  }

  async function play(key) {
    stop();
    const thisAttempt = attempt.current;
    const player = audio.current;
    setEdition(key);
    setCompared(true);
    setNotice("");
    try {
      const url = recordingUrl(key);
      if (player.src !== url) player.src = url;
      else player.currentTime = 0;
      await player.play();
    } catch {
      if (attempt.current === thisAttempt) setNotice("Audio didn’t start. Try again, or follow the printed score.");
    }
  }

  function saveSound() {
    const link = document.createElement("a");
    link.href = recordingUrl(edition);
    link.download = `Vanta-Held-Note-${edition}.wav`;
    link.click();
  }

  function showScore() {
    stop();
    setCompared(true);
    setNotice("Sound is off. Compare the two impressions using the printed score.");
  }

  function select(key) {
    stop();
    setEdition(key);
    setNotice("");
  }

  return <>
    <Head><title>The Held Note | Vanta</title></Head>
    <ShareTags path="/held-note" title={TITLE} description={DESCRIPTION} />
    <main className={styles.page}>
      <nav aria-label="Held Note navigation"><a href="/studio">← Back to the studio</a><span>VANTA / STUDIO IMPRESSIONS</span></nav>
      <header className={styles.header}>
        <p className={styles.label}>A companion to the Chord Press</p>
        <h1>{TITLE}</h1>
        <p>Can a note you’ve stopped playing change the one you play next?</p>
      </header>
      <div className={styles.spread}>
        <figure className={styles.paper}>
          {/* The visible plate and the downloadable file are the same generated SVG. */}
          <img src={art} width="680" height="372" alt="Ink ribbons showing how each synthesized note fades. The hatched ribbon is A3; the green ribbon is E4." />
          <figcaption>{plate.EDITIONS[edition] ?? "First note"} · A printed score, not a recording of a physical plate.</figcaption>
        </figure>
        <section className={styles.card} aria-labelledby="held-controls">
          <h2 id="held-controls">Leave a trace.</h2>
          <p>Hear the first note. Then play the same two notes with the trace held, and with it cleared. The second note doesn’t change; only what’s left of the first does.</p>
          <div className={styles.buttons}>
            <button type="button" onClick={() => play("seed")}>Play first note</button>
            <button type="button" onClick={showScore}>Read without sound</button>
          </div>
          <div className={styles.buttons}>
            <button type="button" onClick={() => play("held")}>Hear with trace</button>
            <button type="button" onClick={() => play("cleared")}>Hear cleared</button>
            <button type="button" onClick={stop}>Stop</button>
          </div>
          <audio ref={audio} preload="none" />
          <p className={styles.status} role="status">{notice || (edition === "held" ? "A3 continues underneath E4." : edition === "cleared" ? "A3 fades out at the E4 entrance. E4 plays alone." : "A3 alone. Nothing plays until you ask.")}</p>
          <div className={styles.buttons} role="group" aria-label="Choose a print without playing sound">
            <button type="button" aria-pressed={edition === "held"} onClick={() => { setCompared(true); select("held"); }}>Show held score</button>
            <button type="button" aria-pressed={edition === "cleared"} onClick={() => { setCompared(true); select("cleared"); }}>Show cleared score</button>
          </div>
          {compared && edition !== "seed" && <div className={styles.download}>
            <a href={art} download={`Vanta-Held-Note-${edition}.svg`}>Save print (SVG)</a>
            <button type="button" onClick={saveSound}>Save sound (WAV)</button>
          </div>}
        </section>
      </div>
      <p className={styles.note}>An artwork about what we keep. Everything is synthesized in your browser. The print and sound are separate files, and nothing is collected.</p>
    </main>
  </>;
}
