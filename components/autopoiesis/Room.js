import { useEffect, useRef, useState } from "react";
import { Listen } from "./shared";
import { clock } from "./player";
import styles from "../../styles/Autopoiesis.module.css";

export default function Room(props) {
  const { sheet, stage, position, move, press, exit, player, turn, quiet, mark, sideLabel, active, ink } = props;
  const dialog = useRef(null);
  const wall = useRef(null);
  const gallery = useRef(null);
  const latest = useRef(props);
  const drag = useRef(null);
  const [status, setStatus] = useState("Lighting the room…");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let alive = true;
    const fallback = () => {
      if (alive) setStatus("The room needs WebGL. Return to the print for the same music and controls.");
    };
    import("./architecture").then(({ enter }) => {
      if (!alive) return;
      const model = enter(wall.current, latest.current, fallback);
      gallery.current = model;
      setStatus("");
      wall.current.focus();
    }).catch(fallback);
    return () => {
      alive = false;
      gallery.current?.dispose();
      gallery.current = null;
      document.body.style.overflow = previous;
      element.close();
    };
  }, []);

  useEffect(() => {
    latest.current = props;
    gallery.current?.update({ sheet, stage, position, mark });
  }, [sheet, sheet.version, stage, position, mark, props]);

  function slide(e) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    const delta = e.clientX - start.x;
    if (!start.moved && Math.hypot(delta, e.clientY - start.y) < 6) return;
    start.moved = true;
    move(start.at + delta * 2.7 / e.currentTarget.clientWidth);
  }

  return (
    <dialog ref={dialog} className={styles.room} aria-label="After You, the listening room"
      onCancel={(event) => { event.preventDefault(); exit(); }}>
      <div className={styles.roomHeader}>
        <span>After You <i aria-hidden="true">/</i> {sideLabel} · {active}</span>
        <button type="button" onClick={exit}>Back to print <span aria-hidden="true">×</span></button>
      </div>
      <div className={styles.volume}>
        <canvas ref={wall} tabIndex={0} role="group" aria-label="The listening room. Left and right arrows walk. Space plays or pauses. On the flat print each fold is keyboard accessible."
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: position };
          }}
          onPointerMove={slide}
          onPointerCancel={() => { drag.current = null; }}
          onPointerUp={(e) => {
            const start = drag.current;
            if (!start || start.id !== e.pointerId) return;
            drag.current = null;
            if (!start.moved) {
              const index = gallery.current?.pick(e.clientX, e.clientY);
              if (index >= 0) press(index);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              move(position + (e.key === "ArrowRight" ? 0.08 : -0.08));
            } else if (e.key === " " && !e.repeat && (!quiet || player.state === "running")) {
              e.preventDefault();
              player.toggle();
            }
          }}
        />
        {status && <p role="status">{status}</p>}
      </div>
      <div className={styles.roomFoot}>
        <Listen player={player} disabled={quiet} compact />
        <span>{clock(player.time)} / {clock(player.total)}</span>
        <button type="button" className={styles.turn} onClick={turn}>Turn over</button>
        <label>Walk
          <input type="range" aria-label="Walk across the room" min="-100" max="100" value={Math.round(position * 100)}
            onChange={(e) => move(Number(e.target.value) / 100)} />
        </label>
        <button type="button" onClick={() => move(0)}>Center</button>
      </div>
      <p className={styles.roomHint}>
        Drag sideways to separate the folds. {ink ? "Touch one to paint it " + ink + "." : "Touch a fold to pass it on."}
      </p>
    </dialog>
  );
}
