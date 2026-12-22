import signalExperience from "../lib/signalExperience";
import chordGeometry from "../lib/chordGeometry";
import enamels from "../lib/enamels";
import ChannelArtifact from "./ChannelArtifact";
import SoundString from "./SoundString";
import styles from "../styles/Home.module.css";

const { createProjectChannelView, didFocusLeaveChannel } = signalExperience;

// Receipts shown before the rest fold away, so a long record stays a line.
const OPEN_RECEIPTS = 4;

function Receipts({ work, links }) {
  return (
    <div className={styles.channelLinks}>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${work.title}: ${link.label} (opens in new tab)`}
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

function Work({ work, picture, channelsById, threads }) {
  const echoes = (work.alsoIn || []).map((id) => channelsById.get(id)).filter(Boolean);
  // One link behind a fold would cost a press to save nothing.
  const folded = work.evidence.length > OPEN_RECEIPTS + 1;

  const text = (
    <>
      <div className={styles.workHead}>
        <h3>{work.title}</h3>
        {work.year && <span className={styles.workYear}>{work.year}</span>}
        <span className={styles.workStatus}>
          <span className={styles.visuallyHidden}>Status: </span>
          {work.status.join(", ")}
        </span>
      </div>
      {work.question && <p className={styles.workQuestion}>{work.question}</p>}
      <p className={styles.workBody}>{work.body}</p>
      {work.detail && (
        <p
          className={
            work.detailKind === "trace" ? styles.workTrace : styles.workDetail
          }
        >
          {work.detail}
        </p>
      )}
      <Receipts work={work} links={folded ? work.evidence.slice(0, OPEN_RECEIPTS) : work.evidence} />
      {folded && (
        <details className={styles.moreReceipts}>
          <summary>{work.evidence.length - OPEN_RECEIPTS} more for {work.title}</summary>
          <Receipts work={work} links={work.evidence.slice(OPEN_RECEIPTS)} />
        </details>
      )}
      {(echoes.length > 0 || threads.length > 0) && (
        <p className={styles.workEchoes}>
          {echoes.length > 0 && (
            <>
              <span>Also sounds in </span>
              {echoes.map((channel, index) => (
                <span key={channel.id}>
                  {index > 0 && ", "}
                  <a href={`#signal-${channel.id}`}>
                    {channel.title}
                  </a>
                </span>
              ))}
            </>
          )}
          {echoes.length > 0 && threads.length > 0 && (
            <span>. </span>
          )}
          {threads.length > 0 && (
            <>
              <span>Carries </span>
              {threads.map((thread, index) => (
                <span key={thread.id}>
                  {index > 0 && ", "}
                  <a href={`#interval-${thread.id}`}>{thread.name}</a>
                </span>
              ))}
            </>
          )}
        </p>
      )}
    </>
  );

  return (
    <li id={`work-${work.id}`} tabIndex={-1} className={styles.workEntry} data-pictured={picture ? "true" : undefined}>
      {picture}
      {picture ? <div>{text}</div> : text}
    </li>
  );
}

// A single figure shows the channel's first work, so it stands beside that one.
// Everything else belongs to the whole channel and hangs over all of it.
const PICTURES_ONE_WORK = new Set(["figure"]);
// How the plate is seen as each channel opens.
const TILTS = [38, 56, 48, 24, 62];

export default function ProjectChannel({
  project,
  index,
  active,
  geometry,
  works,
  channelsById,
  threadsForWork,
  onPreview,
  onPreviewEnd,
  onPlaybackChange,
}) {
  const view = createProjectChannelView(project, index, active);
  const string = geometry.byId[project.id];
  const color = enamels[project.id].ink;
  const artifact = <ChannelArtifact channel={project} onPlaybackChange={onPlaybackChange} />;
  const beside = PICTURES_ONE_WORK.has(project.artifact.kind);
  const title = chordGeometry.measureInk(project.title, string.width);

  const preview = () => onPreview(project.id);
  const endPreviewAfterFocusExit = (event) => {
    if (didFocusLeaveChannel(event.currentTarget, event.relatedTarget)) {
      onPreviewEnd();
    }
  };

  return (
    <section
      id={view.sectionId}
      className={styles.channel}
      aria-labelledby={view.headingId}
      data-signal-channel={project.id}
      data-active={view.active ? "true" : "false"}
      style={{
        "--enamel": color,
        "--length": string.length,
        "--title-em": title.ink.toFixed(3),
        "--title-start": title.start.toFixed(4),
      }}
      onMouseEnter={preview}
      onMouseLeave={onPreviewEnd}
      onFocusCapture={preview}
      onBlurCapture={endPreviewAfterFocusExit}
    >
      <div className={styles.channelOpening}>
        <div className={styles.channelPlate} data-plate={project.id} data-tilt={TILTS[index]} aria-hidden="true" />
        <h2 id={view.headingId} style={{ fontStretch: `${string.width}%` }}>{project.title}</h2>
        <SoundString length={string.length} frequency={project.frequency} color={color} ringing={active} />
        <p className={styles.channelLede}>{project.lede}</p>
      </div>
      <div className={styles.channelBody}>
        {!beside && artifact}
        <ol className={styles.workList} style={{ "--columns": beside ? works.length - 1 : works.length }}>
          {works.map((work, order) => (
            <Work
              key={work.id}
              work={work}
              picture={beside && order === 0 ? artifact : null}
              channelsById={channelsById}
              threads={threadsForWork(work.id)}
            />
          ))}
        </ol>
      </div>
    </section>
  );
}
