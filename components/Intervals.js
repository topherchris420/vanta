import chordGeometry from "../lib/chordGeometry";
import styles from "../styles/Home.module.css";

const { figurePath } = chordGeometry;

// The chord, a few notes at a time. Each thread is a question that recurs
// across channels; tuning it lights those channels together, gives the plate
// their shared figure and, with sound on, plays their notes as one chord.
// Hover and focus preview; a click holds the chord until it is released.
export default function Intervals({
  threads,
  works,
  channels,
  geometry,
  epigraph,
  heldThreadId,
  threadChannels,
  onPreview,
  onPreviewEnd,
  onToggleHold,
}) {
  const worksById = new Map(works.map((work) => [work.id, work]));

  // The section is a rest zone for the scroll tuner: between channels the
  // instrument is quiet, and only a tuned thread sounds here.
  return (
    <section
      id="intervals"
      className={styles.intervals}
      aria-labelledby="intervals-title"
      data-signal-channel="rest"
    >
      <div className={styles.intervalsIntro}>
        <h2 id="intervals-title">Same question, another instrument.</h2>
        <p className={styles.intervalsHint}>
          Each question belongs to more than one channel. Select it to hold its
          notes together and see the figure they share. Esc lets go.
        </p>
        <div className={styles.intervalsPlate} data-plate="intervals" data-ring="1" aria-hidden="true" />
      </div>
      <div>
        <ol className={styles.intervalList}>
          {threads.map((thread) => {
            const notes = channels.filter((channel) => threadChannels(thread).includes(channel.id));
            const held = heldThreadId === thread.id;
            return (
              <li
                key={thread.id}
                id={`interval-${thread.id}`}
                className={styles.interval}
                data-held={held ? "true" : "false"}
              >
                <button
                  type="button"
                  className={styles.intervalTune}
                  aria-pressed={held}
                  aria-describedby={`interval-notes-${thread.id}`}
                  onMouseEnter={() => onPreview(thread.id)}
                  onMouseLeave={onPreviewEnd}
                  onFocus={() => onPreview(thread.id)}
                  onBlur={onPreviewEnd}
                  onClick={() => onToggleHold(thread.id)}
                >
                  <svg className={styles.intervalFigure} viewBox="0 0 100 100" aria-hidden="true">
                    <path d={figurePath(notes.map(({ id }) => geometry.byId[id].harmonic))} />
                  </svg>
                  <span className={styles.intervalQuestion}>{thread.question}</span>
                  <span className={styles.intervalName}>{thread.name}</span>
                  <span id={`interval-notes-${thread.id}`} className={styles.intervalNotes}>
                    <span className={styles.visuallyHidden}>Spans </span>
                    {notes.map((channel) => `${channel.note} ${channel.title}`).join(", ")}
                  </span>
                </button>
                <p className={styles.intervalWorks}>
                  {thread.works.map((id) => <a key={id} href={`#work-${id}`}>{worksById.get(id).title}</a>)}
                </p>
                {thread.coda && <p className={styles.intervalCoda}>{thread.coda}</p>}
              </li>
            );
          })}
        </ol>
        <blockquote className={styles.epigraph}>
          <p>{epigraph.text}</p>
          <footer>
            <a href={epigraph.href} target="_blank" rel="noopener noreferrer">
              {epigraph.source}
            </a>
          </footer>
        </blockquote>
      </div>
    </section>
  );
}
