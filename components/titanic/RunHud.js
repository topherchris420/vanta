import { useEffect, useState } from "react";
import hudText from "../../lib/titanic/hudText";
import styles from "../../styles/BoatDeck.module.css";

const { LINK_BARS, MAP_TICKS, TEXT, braceLine, briefIntro, catchHint, clock, distance, heading, latch, linkLit, mapAt, music, skipLabel, tag, touchPrompt, wireless } = hudText;

// The crossing read every frame (game.hud): the page's screens follow it.
export function useHud(game) {
  const [hud, setHud] = useState(null);
  useEffect(() => {
    if (!game) {
      setHud(null);
      return undefined;
    }
    let frame = 0;
    const read = () => {
      setHud(game.hud);
      frame = requestAnimationFrame(read);
    };
    read();
    return () => cancelAnimationFrame(frame);
  }, [game]);
  return hud;
}

const cx = (...names) => names.filter(Boolean).join(" ");

// hud.gd's mark and caps: the studio's five strokes and a line of capitals.
export function Brand({ text }) {
  return (
    <p className={styles.brand}>
      <span className={styles.mark} aria-hidden="true">
        {[8, 16, 26, 16, 8].map((height, i) => (
          <i key={i} style={{ height }} />
        ))}
      </span>
      <span className={cx(styles.caps, styles.gold)}>{text}</span>
    </p>
  );
}

export function Primary({ children, onClick, className }) {
  return (
    <button type="button" className={cx(styles.primary, className)} onClick={onClick}>
      <span>{children}</span>
      <svg viewBox="0 0 32 16" aria-hidden="true">
        <path d="M1 8h30M23 1l8 7-8 7" />
      </svg>
    </button>
  );
}

export function Secondary({ children, onClick }) {
  return (
    <button type="button" className={styles.secondary} onClick={onClick}>
      {children}
    </button>
  );
}

// The fly-in (brief): the date, the mission's words, the link filling and
// the wireless spelling its call.
function Brief({ hud, touch, onSkip }) {
  const t = hud.time;
  const intro = briefIntro(t);
  const call = wireless(t);
  const lit = linkLit(t);
  return (
    <div className={cx(styles.cinema, styles.briefScreen)}>
      <div className={styles.barTop}>
        <span className={styles.caps}>{TEXT.brief.ship}</span>
        <span className={cx(styles.caps, styles.gold)}>{TEXT.brief.where}</span>
      </div>
      {intro > 0 && (
        <div className={styles.briefDate} style={{ opacity: intro }}>
          <p className={cx(styles.caps, styles.gold)}>{TEXT.brief.signal}</p>
          <p className={styles.briefDay}>{TEXT.brief.day}</p>
          <p className={styles.briefSea}>{TEXT.brief.sea}</p>
        </div>
      )}
      {hud.subtitle && <p className={cx(styles.subtitle, styles.briefSubtitle)}>{hud.subtitle}</p>}
      <div className={styles.barBottom}>
        <span className={cx(styles.caps, styles.mist, styles.fine)}>{TEXT.brief.link}</span>
        <span className={styles.link} aria-hidden="true">
          {Array.from({ length: LINK_BARS }, (_, j) => {
            const e = 4 + 11 * Math.abs(Math.sin(j * 1.81 + t * 4.65)) * Math.sin((Math.PI * j) / LINK_BARS);
            return <i key={j} className={j < lit ? styles.lit : undefined} style={{ height: e }} />;
          })}
        </span>
        {call && (
          <span className={cx(styles.caps, styles.gold, styles.wireless)} style={{ opacity: call.alpha }}>
            {call.text}
          </span>
        )}
        <button type="button" className={styles.skip} onClick={onSkip}>
          {skipLabel(touch)}
        </button>
      </div>
    </div>
  );
}

// Where to go next (task_marker): a diamond over the place, its distance,
// "Turn" at the edge when it is behind.
function Marker({ hud }) {
  const { marker } = hud;
  if (hud.action === "john" && marker.ahead) return null;
  const width = window.innerWidth;
  const height = window.innerHeight;
  let x = marker.x * width;
  let y = marker.y * height;
  const off = x < 62 || x > width - 62 || y < 148 || y > height - 160;
  x = Math.min(width - 62, Math.max(62, x));
  y = Math.min(height - 160, Math.max(148, y));
  if (hud.action && !hud.catching) y -= 38;
  const big = hud.assist > 0 || hud.meters < 11 || hud.time < 7;
  const label = !marker.ahead ? TEXT.playing.turn : hud.meters > 2.1 || off ? distance(hud.meters) : null;
  return (
    <div className={cx(styles.marker, big && styles.big, hud.objective.includes("Optional") && styles.optional)} style={{ left: x, top: y }} aria-hidden="true">
      {label && <span className={styles.markerLabel}>{label}</span>}
      <i />
    </div>
  );
}

// What use does here: the hold bar, or the latch's needle and gold band.
function Prompt({ hud, touch }) {
  if (hud.catching) {
    return (
      <div className={cx(styles.promptBox, styles.latch)} role="status">
        <span className={cx(styles.caps, styles.gold)}>{latch(hud.gearStep)}</span>
        <span className={styles.track}>
          <i className={styles.band} />
          <i className={styles.needle} style={{ left: `${hud.meter * 100}%` }} />
        </span>
        <span>{catchHint(touch)}</span>
      </div>
    );
  }
  return (
    <div className={styles.promptBox} role="status">
      {touch ? (
        <span>{touchPrompt(hud.prompt)}</span>
      ) : (
        <>
          <kbd className={cx(styles.keycap, styles.gold)}>E</kbd>
          <span className={styles.holdWord}>{TEXT.playing.hold}</span>
          <span>{hud.prompt}</span>
        </>
      )}
      <i className={styles.holdBar} style={{ width: `${hud.hold * 100}%` }} />
    </div>
  );
}

// The touch controls (playing on a touch screen): Use and Brace held, Run
// toggled, Find to send the signal and, untimed, to follow it.
function TouchButtons({ game }) {
  const [sprint, setSprint] = useState(false);
  const [held, setHeld] = useState({});
  const hold = (name, down, up) => ({
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setHeld((value) => ({ ...value, [name]: true }));
      down();
    },
    onPointerUp: () => {
      setHeld((value) => ({ ...value, [name]: false }));
      up();
    },
    onPointerCancel: () => {
      setHeld((value) => ({ ...value, [name]: false }));
      up();
    },
  });
  return (
    <div className={styles.touchButtons}>
      <button type="button" className={cx(styles.round, styles.use, held.use && styles.on)} {...hold("use", () => game.use(true), () => game.use(false))}>
        {TEXT.playing.touch.use}
      </button>
      <button type="button" className={cx(styles.round, styles.braceButton, held.brace && styles.on)} {...hold("brace", () => game.brace(true), () => game.brace(false))}>
        {TEXT.playing.touch.brace}
      </button>
      <button
        type="button"
        className={cx(styles.round, styles.dash, sprint && styles.on)}
        aria-pressed={sprint}
        onClick={() => {
          game.sprint(!sprint);
          setSprint(!sprint);
        }}
      >
        {TEXT.playing.touch.dash}
      </button>
      <button
        type="button"
        className={cx(styles.round, styles.assist, held.assist && styles.on)}
        {...hold(
          "assist",
          () => {
            game.signal();
            game.guide(true);
          },
          () => game.guide(false),
        )}
      >
        {TEXT.playing.touch.assist}
      </button>
    </div>
  );
}

// On the deck (playing).
function Deck({ hud, game, touch, locked }) {
  const warn = !hud.free && hud.left < 25;
  const along = mapAt(hud.s);
  return (
    <div className={styles.deckHud}>
      <div className={styles.deckTop}>
        <p className={cx(styles.caps, styles.gold, styles.fine)}>{tag(hud)}</p>
        <p className={styles.objective}>{hud.objective}</p>
      </div>
      <div className={styles.strip} aria-hidden="true">
        <span className={cx(styles.fine, styles.mist)}>{TEXT.playing.aft}</span>
        <span className={styles.stripLine}>
          {MAP_TICKS.map((at) => (
            <i key={at} className={styles.tick} style={{ left: `${at * 100}%` }} />
          ))}
          <i className={styles.stripDone} style={{ width: `${along * 100}%` }} />
          <i className={styles.stripHere} style={{ left: `${along * 100}%` }} />
          <i className={styles.stripEnd} />
        </span>
        <span className={cx(styles.fine, styles.mist)}>{TEXT.playing.bow}</span>
      </div>
      <div className={cx(styles.timer, warn && styles.warn)}>
        <p className={cx(styles.caps, styles.fine)}>{heading(hud.passage)}</p>
        <p className={cx(styles.clock, hud.free && styles.untimed)} data-hud="clock">
          {hud.free ? TEXT.playing.untimed : clock(hud.left)}
        </p>
      </div>
      {!touch && !locked && <p className={cx(styles.fine, styles.mist, styles.lookHint)}>{TEXT.playing.look}</p>}
      <Marker hud={hud} />
      {hud.braceCue > 0 && (
        <div className={cx(styles.braceCue, hud.grip && styles.gripped)} role="alert">
          <span className={styles.caps}>{braceLine({ grip: hud.grip, touch })}</span>
          <i style={{ width: `${Math.min(1, hud.braceCue) * 100}%` }} />
        </div>
      )}
      {hud.action ? <Prompt hud={hud} touch={touch} /> : hud.notice && hud.braceCue <= 0 ? <p className={cx(styles.deckNotice, touch && styles.centred)}>{hud.notice}</p> : null}
      {hud.subtitle ? <p className={styles.subtitle}>{hud.subtitle}</p> : hud.braceCue > 1.7 / 2.62 ? <p className={cx(styles.subtitle, styles.groan)}>{TEXT.playing.groan}</p> : null}
      {touch ? (
        <TouchButtons game={game} />
      ) : (
        <p className={styles.keys} aria-hidden="true">
          {TEXT.playing.keys.map(([key, word]) => (
            <span key={key}>
              <kbd className={styles.keycap}>{key}</kbd>
              {word}
            </span>
          ))}
        </p>
      )}
      {hud.stamina < 0.98 && (
        <span className={cx(styles.stamina, hud.fatigue && styles.tired)} aria-hidden="true">
          <i style={{ width: `${hud.stamina * 100}%` }} />
        </span>
      )}
    </div>
  );
}

// The letter, delivered.
function Letter({ letter, onRead }) {
  return (
    <section className={styles.runLetter} aria-label="The letter">
      <Brand text={TEXT.letter.brand} />
      <div className={styles.letterTo}>
        <p className={cx(styles.caps, styles.gold)}>{TEXT.letter.to}</p>
        <p className={styles.letterName}>{TEXT.letter.name}</p>
        <p className={styles.letterRole}>{TEXT.letter.role}</p>
      </div>
      <div className={styles.sheet}>
        <p className={styles.hand}>{letter}</p>
        <Primary onClick={onRead}>{TEXT.letter.read}</Primary>
      </div>
    </section>
  );
}

// The last hymn: its name, the birth in October, the dedication, the fade.
function Hymn({ hud, onHome }) {
  const m = music(hud.time);
  return (
    <div className={cx(styles.cinema, styles.hymnScreen)}>
      <div className={styles.barTop}>
        <span className={styles.caps}>{TEXT.music.kicker}</span>
        {m.tune > 0 && (
          <span className={cx(styles.caps, styles.mist)} style={{ opacity: m.tune }}>
            {TEXT.music.tune}
          </span>
        )}
      </div>
      {m.born > 0 && (
        <p className={styles.born} style={{ opacity: m.born }}>
          {TEXT.music.born[0]}
          <br />
          {TEXT.music.born[1]}
        </p>
      )}
      {m.dedication > 0 && (
        <p className={styles.dedication} style={{ opacity: m.dedication }}>
          {TEXT.music.dedication}
        </p>
      )}
      <div className={styles.barBottom}>
        <i className={styles.progress} style={{ width: `${m.progress * 100}%` }} />
        <p className={styles.hymnName}>{TEXT.music.hymn}</p>
        <button type="button" className={styles.skip} onClick={onHome}>
          {TEXT.music.back}
        </button>
      </div>
      {m.fade > 0 && <div className={styles.fade} style={{ opacity: m.fade }} />}
    </div>
  );
}

// The run lost: the hymn began before the letter reached John.
function Lost({ onRewind, onUntimed, onTitle }) {
  return (
    <section className={cx(styles.art, styles.lost)} aria-label="The letter undelivered">
      <Brand text={TEXT.lost.brand} />
      <h2 className={styles.headline}>{TEXT.lost.title}</h2>
      {TEXT.lost.lines.map((line) => (
        <p key={line} className={styles.lede}>
          {line}
        </p>
      ))}
      <div className={styles.choices}>
        <Primary onClick={onRewind}>{TEXT.lost.rewind}</Primary>
        <Secondary onClick={onUntimed}>{TEXT.lost.untimed}</Secondary>
        <Secondary onClick={onTitle}>{TEXT.lost.toTitle}</Secondary>
      </div>
    </section>
  );
}

// The crossing's screens over the deck, from the brief to the hymn (the
// lab is Lab.js).
export default function RunHud({ hud, game, touch, locked, letter, onRewind, onUntimed, onTitle }) {
  if (!hud || !game) return null;
  switch (hud.phase) {
    case "brief":
      return <Brief hud={hud} touch={touch} onSkip={() => game.skip()} />;
    case "run":
      return <Deck hud={hud} game={game} touch={touch} locked={locked} />;
    case "letter":
      return <Letter letter={letter} onRead={() => game.proceed()} />;
    case "quiet":
      return <div className={styles.cinema} />;
    case "hymn":
      return <Hymn hud={hud} onHome={() => game.home()} />;
    case "lost":
      return <Lost onRewind={onRewind} onUntimed={onUntimed} onTitle={onTitle} />;
    default:
      return null;
  }
}
