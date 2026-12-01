import Head from "next/head";
import { useEffect, useRef, useState } from "react";
import goetia from "../data/goetia/spirits.json";
import instrument from "../lib/studio/seventyTwo";
import styles from "../styles/SeventyTwo.module.css";

const { createResumeGate, frequency, voice, circlePlan, rankPlan, planEnd, tint, angle, nearest } = instrument;
const { spirits, ranks, source } = goetia;

const SINGULAR = { king: "King", duke: "Duke", prince: "Prince", marquis: "Marquis", president: "President", earl: "Earl", knight: "Knight" };
const PLURAL = { king: "Kings", duke: "Dukes", prince: "Princes", marquis: "Marquises", president: "Presidents", earl: "Earls", knight: "Knights" };
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const join = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const pdf = (page) => `${source.pdf}#page=${page}`;
const level = (volume) => (volume / 100) * 0.3;
const members = Object.fromEntries(ranks.map((rank) => [rank.id, spirits.filter((s) => s.ranks.includes(rank.id)).length]));

export default function SeventyTwo() {
  const [selected, setSelected] = useState(0);
  const [sealIndex, setSealIndex] = useState(0);
  const [rank, setRank] = useState(null);
  const [sound, setSound] = useState("off");
  const [playing, setPlaying] = useState(null);
  const [volume, setVolume] = useState(40);
  const audio = useRef({ context: null, master: null, touch: null, bus: null, timers: [] });
  const resumeGate = useRef(null);
  if (!resumeGate.current) resumeGate.current = createResumeGate();
  const buttons = useRef([]);
  const ring = useRef(null);
  const heading = useRef(null);

  const spirit = spirits[selected];
  const seal = spirit.seals[Math.min(sealIndex, spirit.seals.length - 1)];

  function release() {
    resumeGate.current.cancel();
    const a = audio.current;
    a.timers.forEach(clearTimeout);
    a.timers = [];
    const bus = a.bus;
    a.bus = null;
    if (bus && a.context?.state !== "closed") {
      const t = a.context.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(0, t + 0.06);
      setTimeout(() => bus.disconnect(), 150);
    }
  }

  function stop() {
    release();
    setPlaying(null);
  }

  function close() {
    release();
    const a = audio.current;
    if (a.context && a.context.state !== "closed") a.context.close().catch(() => {});
    a.context = a.master = a.touch = null;
  }

  useEffect(() => {
    const leave = () => {
      close();
      setPlaying(null);
    };
    const hide = () => {
      if (document.hidden) leave();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      close();
    };
  }, []);

  useEffect(() => {
    const { context, master } = audio.current;
    if (context && master && context.state !== "closed") master.gain.setTargetAtTime(level(volume), context.currentTime, 0.03);
  }, [volume]);

  // No AudioContext exists until the visitor turns sound on or presses play.
  function open() {
    const a = audio.current;
    if (a.context && a.context.state !== "closed") return a.context;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) {
      setSound("unavailable");
      return null;
    }
    try {
      const context = new Context();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      const master = context.createGain();
      master.gain.value = level(volume);
      const touch = context.createGain();
      touch.gain.value = 0.7;
      touch.connect(master);
      master.connect(limiter);
      limiter.connect(context.destination);
      Object.assign(a, { context, master, touch });
      return context;
    } catch {
      setSound("unavailable");
      return null;
    }
  }

  function strike(destination, who, step, when) {
    const { context } = audio.current;
    for (const p of voice(who.metals, step)) {
      const end = when + p.attack + p.decay * 1.6;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.frequency.setValueAtTime(p.f, when);
      if (p.kind === "liquid") {
        const wobble = context.createOscillator();
        const depth = context.createGain();
        wobble.frequency.value = p.vibratoHz;
        depth.gain.value = p.f * (2 ** (p.vibratoCents / 1200) - 1);
        wobble.connect(depth);
        depth.connect(oscillator.frequency);
        wobble.start(when);
        wobble.stop(end);
      }
      envelope.gain.setValueAtTime(0.0001, when);
      envelope.gain.exponentialRampToValueAtTime(p.level * 0.5, when + p.attack);
      envelope.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(envelope);
      envelope.connect(destination);
      oscillator.start(when);
      oscillator.stop(end + 0.02);
    }
  }

  function resume(context, start) {
    return resumeGate.current.run(
      context,
      () => audio.current.context === context && !document.hidden,
      start,
      () => {
        close();
        setPlaying(null);
        setSound("blocked");
      },
    );
  }

  function sounding(index) {
    if (document.hidden) return;
    const context = open();
    if (!context) return;
    return resume(context, () =>
      strike(audio.current.touch, spirits[index], spirits[index].n, context.currentTime + 0.01));
  }

  function select(index, { focus = false } = {}) {
    stop();
    setSelected(index);
    setSealIndex(0);
    if (sound === "on") sounding(index);
    if (focus) buttons.current[index]?.focus();
  }

  function toggleSound() {
    if (sound === "on") {
      close();
      setPlaying(null);
      setSound("off");
      return;
    }
    if (document.hidden || !open()) return;
    setSound("on");
    sounding(selected);
  }

  function play() {
    if (playing) {
      stop();
      return;
    }
    if (document.hidden) return;
    const context = open();
    if (!context) return;
    release();
    setSound("on");
    return resume(context, () => {
      const plan = rank ? rankPlan(spirits, rank) : circlePlan(spirits);
      const bus = context.createGain();
      bus.gain.value = 0.55;
      bus.connect(audio.current.master);
      audio.current.bus = bus;
      const lead = 0.08;
      const start = context.currentTime + lead;
      for (const event of plan) strike(bus, spirits[event.index], event.step, start + event.t);
      const timers = plan.map((event) => setTimeout(() => {
        setSelected(event.index);
        setSealIndex(0);
      }, (lead + event.t) * 1000));
      timers.push(setTimeout(() => {
        if (audio.current.bus !== bus) return;
        bus.disconnect();
        audio.current.bus = null;
        audio.current.timers = [];
        setPlaying(null);
      }, (lead + planEnd(plan, spirits) + 0.03) * 1000));
      audio.current.timers = timers;
      setPlaying(rank ?? "circle");
    });
  }

  function pick(event) {
    if (event.target.closest("button")) return;
    const box = ring.current.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    const distance = Math.hypot(dx, dy) / (box.width / 2);
    if (distance < 0.7 || distance > 1.05) return;
    select(nearest((Math.atan2(dx, -dy) * 180) / Math.PI) - 1);
  }

  function key(event) {
    const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next = null;
    if (event.key in moves) next = (selected + moves[event.key] + spirits.length) % spirits.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = spirits.length - 1;
    if (next === null) return;
    event.preventDefault();
    select(next, { focus: true });
  }

  function chooseRank(id) {
    stop();
    setRank((current) => (current === id ? null : id));
  }

  function show(index) {
    select(index);
    heading.current?.focus();
  }

  const playLabel = playing ? "Stop" : rank ? `Play the ${members[rank]} ${PLURAL[rank]}` : "Play all 72";
  const status = sound === "unavailable"
    ? "Web Audio isn't available in this browser. The seals and their entries still work."
    : sound === "blocked"
      ? "Sound couldn’t start. Try turning it on again, or explore the seals silently."
    : playing === "circle"
      ? "Playing all 72 clockwise from the top, then the first again an octave up. About 30 seconds."
      : playing
        ? `Playing the ${members[playing]} ${PLURAL[playing]} in the book's order.`
        : sound === "on"
          ? "Sound is on. Select a seal to strike it."
          : "Silent until you turn sound on. Select a seal to read its entry.";

  return <>
    <Head>
      <title>Seventy-Two | Vanta</title>
      <link rel="canonical" href="https://mitpress.vercel.app/seventy-two" />
      <meta name="description" content="Hear the seventy-two spirits of the Goetia as seventy-two steps of one octave, each seal struck in the metal the book gives its rank." />
    </Head>
    <main className={styles.page}>
      <nav aria-label="Experiment navigation"><a href="/#experiments">← Open experiments</a><a href="/studio">Studio</a></nav>
      <header className={styles.header}>
        <p className={styles.kicker}>VERS3DYNAMICS / A LISTENING INSTRUMENT</p>
        <h1>Seventy‑Two</h1>
        <p>The Lesser Key of Solomon lists seventy-two spirits and says the seals of each rank are made in a metal. Strike them in order and the circle climbs one octave in seventy-two steps.</p>
      </header>

      <div className={styles.transport}>
        <button type="button" onClick={toggleSound} disabled={sound === "unavailable"} aria-pressed={sound === "on"}>
          {sound === "on" ? "Sound on" : sound === "unavailable" ? "Sound unavailable" : "Sound off"}
        </button>
        <button type="button" className={styles.play} onClick={play} disabled={sound === "unavailable"}>{playLabel}</button>
        <label className={styles.volume}>Volume <span>{volume}%</span>
          <input type="range" min="0" max="100" value={volume} onChange={(e) => setVolume(+e.target.value)} />
        </label>
        <p role="status" className={styles.status}>{status}</p>
      </div>

      <div className={styles.stage}>
        <div ref={ring} className={styles.ring} role="radiogroup" aria-label="The seventy-two seals, clockwise from the top in the book's order"
          onClick={pick} onKeyDown={key} data-playing={playing ? "" : undefined}>
          <span className={styles.start} aria-hidden="true" />
          {spirits.map((s, i) => (
            <button key={s.n} ref={(el) => { buttons.current[i] = el; }} type="button" role="radio"
              aria-checked={i === selected} tabIndex={i === selected ? 0 : -1}
              aria-label={`${s.n}, ${s.name}, ${join(s.ranks.map((r) => SINGULAR[r]))}, ${join(s.metals)}`}
              className={styles.medal} data-dim={rank && !s.ranks.includes(rank) ? "" : undefined}
              style={{ "--a": `${angle(s.n)}deg`, "--tint": tint(s.metals), backgroundImage: `url(${s.seals[0].thumb})` }}
              onClick={(e) => { e.stopPropagation(); select(i); }} />
          ))}
          <div className={styles.centre}>
            <img src={seal.src} width="320" height="320" alt={`Seal of ${spirit.name}, figure ${seal.figure} on the plates`} />
          </div>
        </div>

        <section className={styles.detail} aria-labelledby="spirit-name">
          <p className={styles.count}>{spirit.n} of 72</p>
          <h2 id="spirit-name" ref={heading} tabIndex={-1}>{spirit.name}</h2>
          <dl className={styles.facts}>
            <div><dt>Rank</dt><dd>{join(spirit.ranks.map((r) => SINGULAR[r]))}</dd></div>
            <div><dt>Seal metal</dt><dd>{capital(join(spirit.metals))}</dd></div>
            <div><dt>Planet</dt><dd>{join(spirit.planets.map(capital))}</dd></div>
            <div><dt>Legions</dt><dd>{spirit.legions}</dd></div>
            <div><dt>Pitch</dt><dd>{frequency(spirit.n).toFixed(1)} Hz</dd></div>
          </dl>
          {spirit.note && <p className={styles.note}>{spirit.note}</p>}
          {spirit.seals.length > 1 && (
            <div className={styles.seals} role="group" aria-label={`${spirit.name} has two seals`}>
              {spirit.seals.map((s, i) => (
                <button key={s.figure} type="button" aria-pressed={i === sealIndex} onClick={() => setSealIndex(i)}>Seal {i + 1}</button>
              ))}
            </div>
          )}
          <p className={styles.receipts}>
            Entry on <a href={pdf(spirit.pdfPage)}>book page {spirit.bookPage}</a>. Seal is <a href={pdf(seal.pdfPage)}>figure {seal.figure}</a> on the plates.
          </p>
          <div className={styles.step}>
            <button type="button" onClick={() => select((selected + 71) % 72)}>Previous</button>
            <button type="button" onClick={() => select((selected + 1) % 72)}>Next</button>
          </div>
        </section>
      </div>

      <div className={styles.ranks} role="group" aria-label="Show one rank">
        {ranks.map((r) => (
          <button key={r.id} type="button" aria-pressed={rank === r.id} onClick={() => chooseRank(r.id)}
            style={{ "--tint": tint(r.metals) }}>
            <span className={styles.swatch} aria-hidden="true" />
            <strong>{PLURAL[r.id]}</strong>
            <small>{members[r.id]} in {join(r.metals)}</small>
          </button>
        ))}
      </div>

      <section className={styles.notes} aria-labelledby="sources">
        <h2 id="sources">What comes from the book</h2>
        <ul>
          <li>The order of the seventy-two spirits, each one's rank and its legions.</li>
          <li>The metal for each rank's seals (book page 46): Kings gold, Dukes copper, Princes tin, Marquises silver, Presidents mercury, Knights lead, and Earls copper and silver “alike equal”.</li>
          <li>The seals themselves, cropped from the 1916 plates. Eight spirits have two.</li>
        </ul>
        <h2>What was chosen for listening</h2>
        <ul>
          <li>Seventy-two equal steps fill one octave, starting at A3 (220 Hz). Each step is a sixth of a semitone. Playing all 72 ends on Bael again, an octave up, where the circle closes.</li>
          <li>Each metal is struck as an ideal free bar, with overtones at 2.76, 5.40 and 8.93 times the fundamental. How long each rings was chosen by ear: silver longest, lead almost dead.</li>
          <li>Mercury is liquid at room temperature, so a President's note swells and wavers instead of striking.</li>
          <li>A spirit with two ranks sounds every metal they name at once, at equal level. A President who is also an Earl sounds three.</li>
        </ul>
        <p>This plays the shape of a list. It makes no claim about the spirits the book describes.</p>
        <p>
          The text is the 1916 de Laurence printing, which reprints the 1904 translation by S. L. MacGregor Mathers, published by Aleister Crowley.{" "}
          <a href={source.scan}>The scan at the Internet Archive</a> · <a href="https://github.com/topherchris420/vanta/blob/main/docs/goetia.md">How the data and seals were checked</a>
        </p>
        <p>
          The same book's fifth part is the Ars Notoria, the prayers John of Morigny reworked in the early 1300s. <a href="/second-hearing">The Second Hearing</a> borrows a question from his account.
        </p>
      </section>

      <details className={styles.index}>
        <summary>All 72 as a list</summary>
        <table>
          <thead><tr><th scope="col">No.</th><th scope="col">Name</th><th scope="col">Rank</th><th scope="col">Seal metal</th><th scope="col">Legions</th><th scope="col">Entry</th></tr></thead>
          <tbody>
            {spirits.map((s, i) => (
              <tr key={s.n} aria-current={i === selected ? "true" : undefined}>
                <td>{s.n}</td>
                <td><button type="button" onClick={() => show(i)}>{s.name}</button></td>
                <td>{join(s.ranks.map((r) => SINGULAR[r]))}</td>
                <td>{capital(join(s.metals))}</td>
                <td>{s.legions}</td>
                <td><a href={pdf(s.pdfPage)}>p. {s.bookPage}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <footer className={styles.footer}>VANTA / an instrument for noticing.</footer>
    </main>
  </>;
}
