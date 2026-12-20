import { useEffect, useRef, useState } from "react";
import soundtrack from "../../lib/autopoiesis/soundtrack";
import codec from "../../lib/autopoiesis/difference";
import { clock } from "./player";
import { StudyName } from "./shared";
import styles from "../../styles/Autopoiesis.module.css";
import cut from "../../styles/FifthString.module.css";

const { COUNT, SECONDS } = codec;
const { listenToFilm, broken } = soundtrack;
const column = (time) => Math.min(COUNT, Math.floor((time || 0) / SECONDS));

export default function Screening({ film, ready, issue, receive, unsaved }) {
  const player = useRef(null);
  const request = useRef(null);
  const [audioOnly, setAudioOnly] = useState(false);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const clip = player.current;
    function hide() { if (document.hidden) clip?.pause(); }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      clip?.pause();
    };
  }, [audioOnly]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function take(whole) {
    const clip = player.current;
    if (!ready || request.current || !clip) return;
    clip.pause();
    const length = whole ? COUNT : column(clip.currentTime);
    if (!length) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const reply = await listenToFilm(film.sound, length, controller.signal);
      if (!controller.signal.aborted && reply) receive(reply);
    } catch {
      if (!controller.signal.aborted) setError(broken);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const partial = count > 0 && count < COUNT;
  const elapsed = count * SECONDS;
  const stamp = elapsed < 1 ? "0:00." + Math.round(elapsed * 100) : clock(elapsed);
  const progress = (e) => setCount(column(e.currentTarget.currentTime));
  const playback = {
    ref: player, controls: true, preload: "metadata",
    onTimeUpdate: progress, onSeeked: progress, onEnded: () => setCount(COUNT),
    onPlay: (e) => { if (busy) e.currentTarget.pause(); },
  };

  return (
    <section className={styles.work+" "+cut.screening} aria-label="Performance film">
      <div className={cut.projector}>
        {audioOnly ? (
          <>
            <img src={film.poster} alt="Two profiles form a cello on one face of a suspended, five-sided instrument." />
            <audio {...playback} src={film.sound} aria-label="Between Two Ears soundtrack" />
          </>
        ) : (
          <video {...playback} src={film.movie} poster={film.poster} playsInline
            aria-label="Between Two Ears, a film of The Fifth String" aria-describedby="film-story"
            onError={() => { setAudioOnly(true); setCount(0); }}>
            <track kind="captions" label="English" srcLang="en" src={film.captions} />
          </video>
        )}
        <div className={cut.reel}>
          <a href="#x">← Back to the instrument</a>
          <span>1:40 · Stereo</span>
        </div>
      </div>
      <div className={styles.controls+" "+cut.cues}>
        <StudyName number="X">Between <br /><em>Two Ears</em></StudyName>
        <p className={styles.intro}>Stop the film on a gesture. Read the music up to that point and finish the drawing with your hand.</p>
        {audioOnly && <p role="status">The movie isn’t available here. Its soundtrack carries the same prints.</p>}
        <div className={cut.actions}>
          <button type="button" className={styles.listen} onClick={() => take(!partial)} disabled={!ready || busy}>
            {busy ? "Reading stereo…" : partial ? "Read to "+stamp : "Read all five prints"}
          </button>
          {partial && <button type="button" onClick={() => take(true)} disabled={!ready || busy}>Read all five</button>}
        </div>
        {unsaved && <p className={cut.caution}>Reading the film replaces your score and unsaved take. Go back to keep them.</p>}
        {issue && <p role="alert">The print files are unavailable. <a href="#x">Return to the instrument</a> and choose Retry prints.</p>}
        {error && <p role="alert">{error}</p>}
        <details className={styles.details}>
          <summary>How to take a print</summary>
          <p>Use the player to pause or seek. Every quarter second gives you one vertical strip. Read to the playhead to keep an unfinished edge, or take all five pages. You’ll return to the instrument, where you can draw and listen.</p>
          <p>The reader listens to an audio-only copy of the film’s stereo track, about 3.8 MB. Both versions have identical audio packets. Compression leaves specks and skips in the weave. Compare a page to one recovered from an uncompressed WAV.</p>
        </details>
        <details className={styles.details}>
          <summary>Film description &amp; credits</summary>
          <div id="film-story">
            <p>A figure in red glasses walks with a thread. The camera draws back. This is one face of a five-sided instrument hanging in the dark. Four hundred paper strips turn on pivots, showing a second picture behind the first.</p>
            <p>A stair runs through an ear. Two profiles make a cello. The bow breaks. At 1:08 the shutters open on the walker and the ear, facing each other across five strings. A hand catches a crescent. We rise above the instrument.</p>
            <p>From Christopher Woodyard’s drawings, poetry and recordings. Codex wrote the new prints, score and camera movement. The simulated instrument was rendered in Higgsfield. Vers3Dynamics, 2026.</p>
          </div>
        </details>
        {film.other && (
          <div className={cut.reel}>
            {film.eye && <a href={film.eye}>VIII · What the Eye Owes ↗</a>}
            <a href={film.other}>IX · A Walk for Two Cards ↗</a>
          </div>
        )}
      </div>
    </section>
  );
}
