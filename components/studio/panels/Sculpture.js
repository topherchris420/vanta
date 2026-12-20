import { useEffect, useRef } from "react";
import { cabinet, plinths } from "../../../lib/studio/gallery";
import styles from "../../../styles/Studio.module.css";

// Mount only the selected score, after an explicit request. Closing unmounts
// the whole document, including any film, audio context and animation loop.
export function StudyDialog({ study, close }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  function loaded(event) {
    const frame = event.currentTarget.contentDocument;
    // A key inside the score doesn't bubble into the studio.
    frame?.addEventListener("keydown", e => {
      if (e.key === "Escape" && !e.defaultPrevented && !frame.fullscreenElement) close();
    });
  }
  return (
    <dialog ref={dialog} className={styles.studyDialog} aria-label={study.title}
      onCancel={e => { e.preventDefault(); close(); }}>
      <header>
        <button className={styles.hudButton} type="button" onClick={close}>← Back to sculpture</button>
        <a href={study.href} target="_blank" rel="noopener noreferrer">New tab ↗</a>
      </header>
      <iframe title={study.title} src={study.href} onLoad={loaded} allowFullScreen />
    </dialog>
  );
}

// Drag in the unobscured part of the room. The sliders expose the same
// adjustments to keyboard and switch users, including precise increments.
export function SculptureDrag({ object, current, adjust }) {
  const origin = useRef(null);
  const begin = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    origin.current = { x: event.clientX, y: event.clientY, ...current };
  };
  const move = event => {
    const start = origin.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const distance = Math.max(140, event.currentTarget.clientWidth * .6);
    const degrees = start.turn + Math.round((event.clientX - start.x) / distance * 180);
    const amount = start.amount + (start.y - event.clientY) / 225;
    adjust(object.id, {
      form: start.form,
      turn: ((degrees + 180) % 360 + 360) % 360 - 180,
      amount: Math.max(0, Math.min(1, Math.round(amount * 100) / 100)),
    });
  };
  return <div aria-hidden="true" className={styles.sculptureDrag} data-sculpture-drag=""
    onPointerDown={begin} onPointerMove={move} onLostPointerCapture={() => { origin.current = null; }} />;
}

export default function Sculpture({ object, state, actions, content }) {
  const installation = plinths.find(p => p.id === object.id);
  const { panel, text, control } = installation;
  const current = state.sculpture;
  const study = cabinet.find(item => item.form === current.form);
  const update = patch => actions.adjustSculpture(object.id, { ...current, ...patch });
  const art = content.channelsById.art.artifact.panels[panel];
  return (
    <div className={styles.sculpture}>
      {art ? (
        <>
          {state.fallback && <img alt={art.alt} src={art.src} width="180" />}
          <p>{text}</p>
          <button type="button" className={styles.textButton} onClick={() => actions.find("art-" + panel)}>
            See the original artwork →
          </button>
        </>
      ) : (
        <>
          <div className={styles.control}>
            <label htmlFor="study-selection">Choose a study</label>
            <select id="study-selection" value={current.form} onChange={e => update({ form: e.target.value })}>
              {cabinet.map(item => <option key={item.form} value={item.form}>{item.title}</option>)}
            </select>
          </div>
          <p>{study.action}</p>
          <div className={styles.buttonRow}>
            <button type="button" onClick={() => actions.playStudy(study)}>Play here</button>
            <a href={study.href} target="_blank" rel="noopener noreferrer">Open separately ↗</a>
          </div>
          {study.film && (
            <button type="button" className={styles.textButton}
              onClick={() => actions.playStudy({ title: study.film, href: study.href + "-film" })}>
              Watch {study.film} →
            </button>
          )}
        </>
      )}
      {!state.fallback && (
        <fieldset>
          <legend>Drag to turn or reshape</legend>
          <div className={styles.control}>
            <label htmlFor="sculpture-amount">{control || "Spread the two halves"}<output>{Math.round(current.amount*100)}%</output></label>
            <input id="sculpture-amount" type="range" min="0" max="100" value={Math.round(current.amount*100)}
              onChange={e => update({ amount: Number(e.target.value)/100 })} />
          </div>
          <div className={styles.control}>
            <label htmlFor="sculpture-turn">Turn<output>{current.turn}°</output></label>
            <input id="sculpture-turn" type="range" min="-180" max="180" value={current.turn}
              onChange={e => update({ turn: Number(e.target.value) })} />
          </div>
          <button type="button" className={styles.textButton} onClick={() => update({ amount: .32, turn: 0 })}>Reset shape</button>
        </fieldset>
      )}
      <h3 className={styles.subhead}>On the other plinths</h3>
      <nav aria-label="Other sculptures">
        {plinths.filter(p => p.id !== object.id).map(p => (
          <button key={p.id} type="button" className={styles.textButton} onClick={() => actions.find(p.id)}>{p.title} →</button>
        ))}
      </nav>
      {!art && <button type="button" className={styles.textButton} onClick={() => actions.find("coda")}>Make a print at the Chord Press →</button>}
    </div>
  );
}
