import { useState, useEffect, useRef } from "react";
import FifthString from "./FifthString";
import AfterYou from "./AfterYou";
import Consonants from "./Consonants";
import styles from "../../styles/Autopoiesis.module.css";

const studio = {
  eye: true,
  walk: true,
  film: {
    other: "#ix-film",
    eye: "#viii-film",
    movie: "/autopoiesis/between-two-ears.mp4",
    poster: "/autopoiesis/between-two-ears.webp",
    sound: "/autopoiesis/between-two-ears.m4a",
    captions: "/autopoiesis/between-two-ears.vtt",
  },
  Rosin: "/autopoiesis/Rosin.wav",
  prints: [1,2,3,4,5].map(n => "/autopoiesis/string-" + n + ".webp"),
  image: "/autopoiesis/after-you.webp", Mouth: "/autopoiesis/Mouth.wav", Petiole: "/autopoiesis/Petiole.wav",
};

export default function Collection({ assets = studio, initial = "ix" }) {
  const [study, setStudy] = useState(initial);
  const earlier = study === "viii" || study === "viii-film";
  const screening = study === "x-film" && Boolean(assets.film);
  const fifth = study === "x" || study === "x-film";
  // Keep the scores while changing studies in this tab.
  const drawer = useRef({ pair: null, loan: null, string: null });
  useEffect(() => {
    const select = (event) => {
      const hash = location.hash.toLowerCase();
      const current = ["#viii", "#viii-film", "#ix", "#ix-film", "#x", "#x-film"].includes(hash);
      setStudy(current ? hash.slice(1) : initial);
      if (event && current) window.scrollTo(0, 0);
    };
    select();
    window.addEventListener("hashchange", select);
    return () => window.removeEventListener("hashchange", select);
  }, [initial]);

  return (
    <div className={styles.collection}>
      <h1 className={styles.only}>Autopoiesis: Studies in Recursive Expression</h1>
      <nav className={styles.studies} aria-label="Autopoiesis studies">
        <span>Studies in Recursive Expression</span>
        <a href="#viii" aria-current={earlier ? "true" : undefined}><b>VIII</b> Borrowed Consonants</a>
        <a href="#ix" aria-current={study === "ix" || study === "ix-film" ? "true" : undefined}><b>IX</b> After You</a>
        <a href="#x" aria-current={fifth ? "true" : undefined}><b>X</b> The Fifth String</a>
      </nav>
      {fifth ? <FifthString assets={assets} drawer={drawer} screening={screening} /> : earlier ? <Consonants assets={assets} loan={drawer.current.loan} screening={study === "viii-film" && assets.eye} /> : <AfterYou assets={assets} drawer={drawer} screening={study === "ix-film" && assets.walk} />}
      <noscript>The print can be viewed here. Playing the studies and passing a fold require JavaScript.</noscript>
      <section className={styles.colophon} aria-label="About the collaboration">
        <div>
          <h2>Autopoiesis</h2>
          <p>Studies in Recursive Expression</p>
          <span>Vers3Dynamics · 2026</span>
        </div>
        {fifth ? (
          <div>
            <p>In the fourth slide of <a href="https://www.instagram.com/ciao_chris/p/CDtfRzehv4X/">language</a>,
              Christopher Woodyard imagines a cello with an invisible fifth string. One slide later an idea slips through
              “your ear.” On the back of <a href="https://www.instagram.com/ciao_chris/p/CLV3JGvhlh_/">Life of a Line</a>
              {" "}it slips through “my ear.” Who played the note between them?</p>
            <p>When a stereo recording travels from one listener to another, the line between their ears carries a book.
              Send the WAV to someone with this instrument. Let them open it here, pull a thread and send back the next edition.</p>
            <details className={styles.details}>
              <summary>Credits &amp; method</summary>
              <p>Christopher Woodyard set the direction. The crossed step comes from his
                {" "}<a href="https://www.instagram.com/ciao_chris/p/CglfvE8uL4R/">walker</a>, the bow from a
                {" "}<a href="https://www.instagram.com/ciao_chris/p/B-srQiNhAMe/">strip of patterned cloth</a> and the break from
                {" "}<a href="https://www.instagram.com/ciao_chris/p/CFHiNPGhoZz/">present, future</a>.
                Codex wrote the new verse, prints, music, SuperCollider instruments and browser code.</p>
              <p>Four-second passages from <a href="https://chriswoodyard.bandcamp.com/">Indigo People</a> give each page its rhythm.
                In order, Eye of the Beholder, Quadratic Equation, scene 3, T E N E T and Jan Vermeer.
                The R.A.I.N. Lab Team performed on <em>y not</em>, recorded by Woodyard.
                The score uses timings and relative accents. All the sounds are newly synthesized.</p>
              <p>Every quarter second a strip of ink sounds at eighty pitches. The fifth string enters the speakers with
                opposite signs. Subtract one channel from the other and the four shared strings fall away. The two phases of
                each pitch yield a pair of ink strengths. A little of each recovered page turns upside down in the next.</p>
              <p>Only the stereo samples carry the image. The 80 × 80 impressions lose fine type and grain.
                Saving a WAV shares a coarse picture of any image you supplied. No account, upload or microphone is needed.</p>
            </details>
          </div>
        ) : (
        <div>
          <p>In Christopher Woodyard’s <a href="https://www.instagram.com/ciao_chris/p/CJwbrTVBBxf/">crossing the street</a>,
            two faces share a line. Turn to the next picture and a hand holds a flower woven from narrow strips.
            What could a stranger give you by taking something away?</p>
          <p>Christopher’s <a href="https://www.instagram.com/ciao_chris/p/B8IqnbwBiDV/">poem about the key of the eyes</a> gives
            the music its E♭. The change of direction comes from <a href="https://www.instagram.com/ciao_chris/p/C-aRXFhuDGo/">No AI is the Future</a>.
            The impulse to let a pluck finish a sung phrase comes from listening to
            {" "}<a href="https://chriswoodyard.bandcamp.com/album/y-not">Without a Name</a>.</p>
          <details className={styles.details}>
            <summary>Credits &amp; method</summary>
            <p>Christopher Woodyard set the direction. His pictures, writing and Bandcamp recordings prompted these studies. The R.A.I.N. Lab Team is credited with the performance on <em>y not</em> and Woodyard with recording it. SkyDive supplied an earlier five-note phrase. Codex wrote these two new scores, drawings, synthesis programs and instruments.</p>
            <p>SuperCollider made the sounds. Web Audio plays the parts as you change them. The music uses no album samples. No microphone, login or installation is needed.</p>
            <p>The optical score reads ten areas of visible pigment. Rotating a scrap also reverses its five accents. Erase its ink and its note disappears. Save a changed print to begin a different performance.</p>
          </details>
        </div>
        )}
      </section>
    </div>
  );
}
