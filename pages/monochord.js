import Head from "next/head";
import { useEffect, useRef, useState } from "react";
import monochord from "../lib/studio/monochord";
import styles from "../styles/Monochord.module.css";

const { INTERVALS, OPEN_HZ, HALL, DEFAULT_INKS, interval, playbackPlan } = monochord;
const hallChapter = "https://en.mouseia.org/read/hall-secret-teachings/trn_hall_secret_teachings_mouseia?view=original#:~:text=Red%2Cwhen%20posited%20as%20the%20lowest";

function StringPlate({ current, ink, playing }) {
  const end = 55 + current.length * 650;
  const center = (55 + end) / 2;
  const seams = Array.from({ length: current.parts[1] + 1 }, (_, i) =>
    55 + i * 650 / current.parts[1]);
  return <figure className={styles.plate}>
    <div className={styles.plateTop}><span>FIG. 01</span><span>THE VIBRATING LENGTH</span></div>
    <svg viewBox="0 0 760 212" aria-hidden="true">
      <defs>
        <pattern id="monochord-paper" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1" r=".55" fill="#605239" opacity=".22" />
        </pattern>
      </defs>
      <rect x="22" y="16" width="716" height="180" rx="2" fill="url(#monochord-paper)" stroke="#b9a88a" />
      <path d="M55 114H705" stroke="#73634b" strokeWidth="2" strokeDasharray="5 6" />
      <path d={`M55 114 Q${center} 19 ${end} 114 Q${center} 201 55 114Z`} fill={ink} opacity=".1" />
      <path d={`M55 114 Q${center} 19 ${end} 114 M55 114 Q${center} 201 ${end} 114`} stroke={ink} opacity=".5" strokeWidth="2" fill="none" />
      <path className={playing ? styles.motion : undefined} d={`M55 114 H${end}`} stroke={ink} strokeWidth="5" />
      <circle cx={55} cy={114} r="5" fill="#3f3324" />
      <circle cx={705} cy={114} r="5" fill="#3f3324" />
      <path d={`M${end - 9} 133 L${end} 115 L${end + 9} 133Z`} fill="#3f3324" />
      {seams.map((x, i) => <path key={i} d={`M${x} 159v13`} stroke="#73634b" strokeWidth="2" />)}
    </svg>
    <figcaption><span>Solid: sounding length</span><span>Triangle: bridge</span></figcaption>
  </figure>;
}

export default function Monochord() {
  const [selected, setSelected] = useState("open");
  const [palette, setPalette] = useState("hall");
  const [inks, setInks] = useState(DEFAULT_INKS);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState("");
  const player = useRef(null);
  const current = interval(selected);
  const ink = palette === "hall" ? HALL[current.degree].ink : inks[current.degree];

  function stop({ update = true } = {}) {
    const previous = player.current;
    player.current = null;
    if (previous && previous.state !== "closed") previous.close().catch(() => {});
    if (update) setPlaying(false);
  }

  useEffect(() => {
    const leave = () => stop();
    const hide = () => { if (document.hidden) leave(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      stop({ update: false });
    };
  }, []);

  async function pluck(compare) {
    stop();
    setMessage("");
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) {
      setMessage("Sound is unavailable. You can still compare lengths, ratios, and colors.");
      return;
    }
    let context;
    try {
      context = new Audio();
      player.current = context;
      setPlaying(true);
      await context.resume();
      if (player.current !== context) return;
      if (context.state !== "running") throw new Error("Audio did not start");
      const start = context.currentTime + 0.03;
      const plan = playbackPlan(selected, compare);
      const envelopes = [0.16, 0.04, 0.019, 0.008];
      for (const [i, note] of plan.entries()) {
        envelopes.forEach((peak, partial) => {
          const node = context.createOscillator();
          const gain = context.createGain();
          const t = start + note.at;
          const decay = 0.78 / (1 + partial * 0.31);
          node.frequency.value = note.hz * (partial + 1);
          node.connect(gain);
          gain.connect(context.destination);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(peak, t + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
          if (i === plan.length - 1 && partial === 0) {
            node.onended = () => { if (player.current === context) stop(); };
          }
          node.start(t);
          node.stop(t + decay + 0.01);
        });
      }
    } catch {
      if (!context || player.current === context) {
        stop();
        setMessage("Sound couldn’t start. Try Pluck again, or explore silently.");
      }
    }
  }

  return <>
    <Head>
      <title>The Monochord | Vanta</title>
      <link rel="canonical" href="https://mitpress.vercel.app/monochord" />
      <meta name="description" content="Pluck one virtual string. Hear the octave, fifth and fourth, then change the colors without changing the pitch." />
    </Head>
    <main className={styles.page}>
      <nav aria-label="Experiment navigation"><a href="/#experiments">← Open experiments</a><a href="/studio">Studio</a></nav>
      <header className={styles.header}>
        <p className={styles.kicker}>VERS3DYNAMICS / A LISTENING INSTRUMENT</p>
        <h1>The Monochord</h1>
        <p>Shorten a string to change its pitch. Change its color to see what stays the same.</p>
      </header>
      <div className={styles.bench}>
        <StringPlate current={current} ink={ink} playing={playing} />
        <section className={styles.score} aria-labelledby="interval-name" aria-live="polite">
          <p className={styles.kicker}>AT THE BRIDGE</p>
          <h2 id="interval-name">{current.name}</h2>
          <dl>
            <div><dt>String length</dt><dd>{current.lengthText}</dd></div>
            <div><dt>Pitch ratio</dt><dd>{current.ratioText}</dd></div>
            <div><dt>Frequency</dt><dd>{Number(current.hz.toFixed(2))} Hz</dd></div>
          </dl>
        </section>
      </div>
      <div className={styles.controls}>
        <fieldset>
          <legend>Set the bridge</legend>
          <div className={styles.stops}>
            {INTERVALS.map(({ id, name, parts }) => <button key={id} type="button" aria-pressed={selected === id}
              onClick={() => { stop(); setSelected(id); }}>
              <strong>{name}</strong><span>{parts.join("/")}</span>
            </button>)}
          </div>
        </fieldset>
        <div className={styles.actions}>
          <button type="button" className={styles.pluck} onClick={() => pluck(false)}>Pluck string</button>
          <button type="button" onClick={() => pluck(true)} disabled={selected === "open"}>Hear open, then selected</button>
          <button type="button" onClick={() => stop()} disabled={!playing}>Stop sound</button>
        </div>
        <p className={styles.status} role="status">{message || (playing ? "Playing the string." : "Sound starts only when you play a note.")}</p>
      </div>
      <section className={styles.inks} aria-labelledby="ink-heading">
        <div><p className={styles.kicker}>COLOR / A CHOICE</p><h2 id="ink-heading">Give the notes a palette.</h2>
          <p>Hall paired scale degrees with colors: red for Do, green for Fa, blue for Sol. The octave returns to Do. Pick new inks and play the same interval: the sound won’t change.</p>
        </div>
        <div>
          <div className={styles.actions} role="group" aria-label="Color palette">
            <button type="button" aria-pressed={palette === "hall"} onClick={() => setPalette("hall")}>Hall’s palette</button>
            <button type="button" aria-pressed={palette === "custom"} onClick={() => setPalette("custom")}>My palette</button>
          </div>
          <div className={styles.swatches}>
            {Object.entries(HALL).map(([degree, { name, ink: hallInk }]) => palette === "hall" ?
              <div className={styles.swatch} key={degree}><span style={{ backgroundColor: hallInk }} /><span>{degree} · {name}</span></div> :
              <label className={styles.swatch} key={degree}><input type="color" aria-label={`${degree} color`} value={inks[degree]}
                onChange={event => { const value = event.target.value; setInks(old => ({ ...old, [degree]: value })); }} />{degree}</label>)}
          </div>
        </div>
      </section>
      <footer className={styles.footer}>
        <p><strong>The physics:</strong> On an ideal string with the same tension and mass per unit length, halving the sounding length doubles the frequency. Here the open string is {OPEN_HZ} Hz; the sound and drawing are synthetic.</p>
        <p><strong>The interpretation:</strong> Manly Palmer Hall’s 1928 chapter <a href={hallChapter}>“The Pythagorean Theory of Music and Color”</a> supplies the color analogy, not a physical conversion from sound to light.</p>
        <p>Compare with <a href="/seventy-two">Seventy-Two</a>, which divides an octave into 72 equal steps instead of choosing intervals from simple ratios.</p>
      </footer>
    </main>
  </>;
}
