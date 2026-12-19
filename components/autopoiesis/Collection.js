import { useState, useEffect, useRef } from "react";
import AfterYou from "./AfterYou";
import Consonants from "./Consonants";
import styles from "../../styles/Autopoiesis.module.css";

const studio = {
  image: "/autopoiesis/after-you.webp", Mouth: "/autopoiesis/Mouth.wav", Petiole: "/autopoiesis/Petiole.wav",
};

export default function Collection({ assets = studio }) {
  const [earlier, setEarlier] = useState(false);
  // The two prints survive a trip to the other study in this tab only.
  const drawer = useRef({ pair: null, loan: null });
  useEffect(() => {
    const select = (event) => {
      const hash = location.hash.toLowerCase();
      setEarlier(hash === "#viii");
      if (event && (hash === "#ix" || hash === "#viii")) window.scrollTo(0, 0);
    };
    select();
    window.addEventListener("hashchange", select);
    return () => window.removeEventListener("hashchange", select);
  }, []);

  return (
    <div className={styles.collection}>
      <h1 className={styles.only}>Autopoiesis: Studies in Recursive Expression</h1>
      <nav className={styles.studies} aria-label="Autopoiesis studies">
        <span>Studies in Recursive Expression</span>
        <a href="#viii" aria-current={earlier ? "true" : undefined}><b>VIII</b> Borrowed Consonants</a>
        <a href="#ix" aria-current={!earlier ? "true" : undefined}><b>IX</b> After You</a>
      </nav>
      {earlier ? <Consonants assets={assets} loan={drawer.current.loan} /> : <AfterYou assets={assets} drawer={drawer} />}
      <noscript>The print can be viewed here. Playing the studies and passing a fold require JavaScript.</noscript>
      <section className={styles.colophon} aria-label="About the collaboration">
        <div>
          <h2>Autopoiesis</h2>
          <p>Studies in Recursive Expression</p>
          <span>Vers3Dynamics · 2026</span>
        </div>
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
      </section>
    </div>
  );
}
