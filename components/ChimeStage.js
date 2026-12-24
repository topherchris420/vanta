import { useEffect, useRef, useState } from "react";
import signal from "../lib/signalExperience";
import enamels from "../lib/enamels";
import { getSafePixelRatio, isMobileDevice } from "../lib/runtimeCapabilities";
import styles from "../styles/Home.module.css";

// Pixel sizes of the five stills. A bell is drawn a millimetre to the pixel
// (lib/bells/profiles.js), so these are also its measurements.
const SIZES = {
  writing: [146, 452],
  instruments: [252, 394],
  worlds: [254, 454],
  art: [242, 394],
  music: [210, 449],
};
const COUNTED = { 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight" };
const WALKING = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"]);

// Five bells, each on a cord as long as its string. Striking one gives the
// sand below its figure and offers that channel's works. They hang and swing
// by lib/bells: drawn in WebGPU where there is any, and as five stills where
// there is not. With scripts off the same five are links to their channels.
export default function ChimeStage({ channels, geometry, worksById, struckId, soundEnabled,
  soundAvailable, onEnable, onStrike, onRelease, coda, onChord, recordingPlaying }) {
  const keys = useRef([]);
  const hanging = useRef(null);
  const canvas = useRef(null);
  const room = useRef(null);
  const session = useRef(null);
  const grip = useRef(null);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(false);
  const [inside, setInside] = useState(false);
  const selected = channels.find(({ id }) => id === struckId) ?? null;
  const voices = signal.createStrum(coda.frequencies).voices;
  useEffect(() => setReady(true), []);

  useEffect(() => {
    if (!ready) return undefined;
    let gone = false;
    let made = null;
    let waiting = 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    const begin = async () => {
      const { createSession } = await import("../lib/bells/session");
      if (gone || !hanging.current) return;
      const mobile = isMobileDevice();
      // The browser checks run on a software adapter, which most often cannot present.
      const checks = window.__bellChecks ?? {};
      made = createSession({
        canvas: canvas.current,
        stage: hanging.current,
        ids: channels.map(({ id }) => id),
        harmonics: channels.map(({ id }) => geometry.byId[id].harmonic),
        enamels,
        mobile,
        quiet: still.matches,
        pixelRatio: getSafePixelRatio(window.devicePixelRatio, mobile),
        onLive: setLive,
        onRoom: setInside,
        ...checks,
      });
      session.current = made;
      if (window.__bellChecks) window.__bells = made;
      made.open();
    };
    // The page comes first; the bells are already hanging in it as stills.
    const soon = () => begin().catch((error) => console.warn("The bells stay as stills.", error));
    if (window.requestIdleCallback) waiting = window.requestIdleCallback(soon, { timeout: 1500 });
    else waiting = window.setTimeout(soon, 200);
    return () => {
      gone = true;
      (window.cancelIdleCallback ?? window.clearTimeout)(waiting);
      made?.dispose();
      session.current = null;
      setLive(false);
      setInside(false);
    };
    // The channels are fixed when the page is built.
  }, [ready]);

  useEffect(() => {
    session.current?.sound(struckId ? [struckId] : channels.map(({ id }) => id));
  }, [struckId, live]);

  // Standing among them is a dialog: the page behind waits, Escape leaves, and
  // focus goes back to where it came from.
  useEffect(() => {
    const dialog = room.current;
    if (!dialog) return undefined;
    if (inside && !dialog.open) dialog.showModal();
    if (!inside && dialog.open) dialog.close();
    if (inside) document.documentElement.dataset.room = "open";
    session.current?.refit();
    return () => { delete document.documentElement.dataset.room; };
  }, [inside]);

  function play(channel, at) {
    session.current?.ring(channel.id, at);
    onStrike(channel);
  }

  function ringAll() {
    channels.forEach((channel) => session.current?.ring(channel.id, {
      delay: voices.find(({ frequency }) => frequency === channel.frequency)?.delay ?? 0,
      hard: 0.8,
    }));
  }

  function playAll() {
    // Enabling audio already sounds the chord, in Home.
    if (soundEnabled) onChord(coda.frequencies);
    else onEnable();
    ringAll();
    onRelease();
  }

  function move(event, index) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = signal.resolveRailKeyIndex({ key: event.key, index, count: channels.length });
    if (next === null) return;
    event.preventDefault();
    keys.current[next]?.focus();
  }

  // Press and move to take hold of a bell; press and let go to strike it.
  function press(event, id) {
    if (event.button) return;
    grip.current = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, holding: false };
  }
  function pull(event) {
    const held = grip.current;
    if (!held || held.holding || held.pointer !== event.pointerId) return;
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < 7) return;
    held.holding = Boolean(session.current?.take(held.id, event));
    if (held.holding) event.currentTarget.setPointerCapture(event.pointerId);
  }
  function release(event) {
    if (grip.current?.pointer !== event.pointerId) return;
    if (grip.current.holding) session.current?.letGo();
    else grip.current = null;
  }
  function strike(event, channel) {
    // The click that ends a pull is not a blow.
    const pulled = grip.current?.holding;
    grip.current = null;
    if (pulled) return;
    play(channel, event.detail ? { x: event.clientX, y: event.clientY } : undefined);
  }

  // In the room: a tap strikes or walks, a drag looks round, or pulls a bell.
  function roomPress(event) {
    if (event.button || event.target.closest("button")) return;
    const at = session.current?.bellAt(event.clientX, event.clientY);
    grip.current = {
      id: at === null || at === undefined ? null : channels[at].id,
      pointer: event.pointerId, x: event.clientX, y: event.clientY, holding: false, looking: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function roomPull(event) {
    const held = grip.current;
    if (!held || held.pointer !== event.pointerId) return;
    if (held.looking) {
      session.current?.look(event.clientX - held.x, event.clientY - held.y);
      held.x = event.clientX;
      held.y = event.clientY;
      return;
    }
    if (held.holding || Math.hypot(event.clientX - held.x, event.clientY - held.y) < 7) return;
    if (held.id) held.holding = Boolean(session.current?.take(held.id, event));
    held.looking = !held.holding;
  }
  function roomRelease(event) {
    const held = grip.current;
    if (!held || held.pointer !== event.pointerId) return;
    grip.current = null;
    if (held.holding) session.current?.letGo();
    else if (!held.looking && event.type === "pointerup") {
      const id = session.current?.touch(event.clientX, event.clientY);
      if (id) play(channels.find((channel) => channel.id === id), { x: event.clientX, y: event.clientY });
    }
  }
  function roomKey(event, down) {
    const name = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (!WALKING.has(name) || (down && (event.altKey || event.ctrlKey || event.metaKey))) return;
    event.preventDefault();
    session.current?.key(name, down);
  }

  const string = selected && geometry.byId[selected.id];

  return (
    <section className={styles.instrument} aria-label="Portfolio instruments" data-live={live || undefined}>
      <canvas ref={canvas} className={styles.bells} aria-hidden="true" />
      <div className={styles.chimes} ref={hanging}>
        {channels.map((channel, index) => {
          const { length } = geometry.byId[channel.id];
          const [width, height] = SIZES[channel.id];
          const active = channel === selected;
          const content = (
            <>
              <span className={styles.pendant} aria-hidden="true" data-pendant="">
                <span className={styles.thread} data-cord="" />
                <span className={styles.lantern} data-still="" style={{
                  aspectRatio: `${width} / ${height}`,
                  "--span": width / 254,
                  backgroundImage: `url("/chimes/${channel.id}.webp")`,
                }} />
              </span>
              <span className={styles.chimeName}>
                <span className={styles.chimeNote}>{channel.note}</span>
                <span className={styles.chimeTitle}>{channel.title}</span>
              </span>
            </>
          );
          const look = {
            "--length": length,
            "--enamel": enamels[channel.id].ink,
          };
          const className = styles.chime;
          return ready ? (
            <button type="button" key={channel.id} className={className} style={look} data-bell=""
              ref={(node) => { keys.current[index] = node; }}
              data-hushed={selected && !active ? "true" : undefined}
              onKeyDown={(event) => move(event, index)} onClick={(event) => strike(event, channel)}
              onPointerDown={(event) => press(event, channel.id)} onPointerMove={pull}
              onPointerUp={release} onPointerCancel={release}
              onPointerEnter={() => session.current?.hover(channel.id)}
              onPointerLeave={() => session.current?.hover(null)}
              aria-pressed={active} aria-controls="chime-works">
              {content}
            </button>
          ) : (
            <a href={`#signal-${channel.id}`} key={channel.id} className={className} style={look}>{content}</a>
          );
        })}
      </div>
      <div className={styles.readout} id="chime-works" aria-live="polite" aria-atomic="true"
        style={selected ? { "--enamel": enamels[selected.id].ink } : undefined}>
        {selected ? (
          <>
            <p className={styles.readoutNote}>
              <a href={`#signal-${selected.id}`} style={{ fontStretch: `${string.width}%` }}>{selected.title}</a>
              <span>{selected.note} at {selected.frequency} Hz, drawn with {COUNTED[string.harmonic]} lobes</span>
            </p>
            <p className={styles.readoutWorks}>
              {selected.works.map((id) => (
                <a key={id} href={`#work-${id}`}>{worksById.get(id).title}</a>
              ))}
            </p>
          </>
        ) : (
          <p className={styles.readoutInvite}>Strike a chime. The sand takes its shape.</p>
        )}
      </div>
      <div className={styles.chimeActions}>
        {ready && soundAvailable && !recordingPlaying && (
          <button type="button" onClick={playAll}>{soundEnabled ? "Play the chord" : "Turn sound on"}</button>
        )}
        {live && <button type="button" onClick={() => session.current?.enter()}>Stand among them</button>}
        {!selected && !live && <a href="#practice">Scroll to tune</a>}
        {selected && (
          <button type="button" onClick={() => { ringAll(); onRelease(); }}>
            Show all five
          </button>
        )}
      </div>
      {ready && (
        <dialog ref={room} className={styles.bellRoom} aria-label="Among the bells"
          onCancel={(event) => { event.preventDefault(); session.current?.leave(); }}
          onKeyDown={(event) => roomKey(event, true)} onKeyUp={(event) => roomKey(event, false)}
          onPointerDown={roomPress} onPointerMove={roomPull} onPointerUp={roomRelease} onPointerCancel={roomRelease}>
          <button type="button" className={styles.roomLeave} onClick={() => session.current?.leave()}>Step back</button>
          <p className={styles.roomHint}>Drag to look round. Tap the floor to walk. Strike a bell, or take hold of it.</p>
          <div className={styles.roomBells}>
            {channels.map((channel) => (
              <button type="button" key={channel.id} aria-pressed={channel === selected}
                style={{ "--enamel": enamels[channel.id].ink }} onClick={() => play(channel)}>
                <span>{channel.note}</span> {channel.title}
              </button>
            ))}
            <button type="button" onClick={playAll} disabled={!soundAvailable || recordingPlaying}>
              {soundEnabled ? "All five" : "Turn sound on"}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
