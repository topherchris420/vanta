import Head from "next/head";
import Navbar from "../components/Navbar";
import SoundString from "../components/SoundString";
import practice from "../data/practice";
import chordGeometry from "../lib/chordGeometry";
import homeFont from "../lib/homeFont";
import homeStyles from "../styles/Home.module.css";
import styles from "../styles/NotFound.module.css";

// The longest string, with no name on it. The numerals are set to its length.
const geometry = chordGeometry.createChordGeometry(practice.channels);
const { id, length, width } = geometry.strings.reduce((a, b) => (b.length > a.length ? b : a));
const { frequency } = practice.channels.find((channel) => channel.id === id);
const numerals = chordGeometry.measureInk("404", width);

export default function NotFound() {
  return (
    <div className={`${homeFont.variable} ${homeStyles.container}`} id="top">
      <Head>
        <title>Off signal — Christopher Woodyard</title>
        <meta name="robots" content="noindex" />
      </Head>
      <a href="#main-content" className={homeStyles.skipLink}>
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className={styles.notFound}>
        <div className={styles.span} style={{ "--ink": numerals.ink.toFixed(3), "--start": numerals.start.toFixed(4) }}>
          <h1 className={styles.title} style={{ fontStretch: `${width}%` }}>404</h1>
          <SoundString length={length} frequency={frequency} color="var(--paper)" />
        </div>
        <p className={styles.text}>
          Off signal. Nothing is broadcasting on this frequency. The page may
          have moved, or it never existed.
        </p>
        <a href="/" className={homeStyles.primary}>
          Back to the signal
        </a>
      </main>
    </div>
  );
}
