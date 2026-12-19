import { useEffect, useRef, useState } from "react";
import optics from "../../lib/autopoiesis/photo";
import styles from "../../styles/Autopoiesis.module.css";

const labels = ["top left", "top right", "bottom right", "bottom left"];
const initial = [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]];
const clamp = (x) => Math.max(0, Math.min(1, x));
const imageSize = 1800;

export default function Photograph({ source, close, accept }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const target = useRef(null);
  const [points, setPoints] = useState([]);
  const [cursor, setCursor] = useState(initial[0]);
  const [adjust, setAdjust] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [pixels, setPixels] = useState(null);

  useEffect(() => {
    const element = dialog.current;
    const c = canvas.current;
    const ratio = Math.min(1, 2700 / Math.max(source.naturalWidth, source.naturalHeight));
    c.width = Math.max(1, Math.round(source.naturalWidth * ratio));
    c.height = Math.max(1, Math.round(source.naturalHeight * ratio));
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "white";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(source, 0, 0, c.width, c.height);
    setPixels(g.getImageData(0, 0, c.width, c.height));
    element.showModal();
    c.focus();
    return () => element.close();
  }, [source]);

  useEffect(() => {
    if (points.length !== 4) {
      setPreview(null);
      return;
    }
    try {
      const result = optics.flatten(pixels, points, imageSize, adjust);
      target.current.getContext("2d").putImageData(new ImageData(result.data, imageSize, imageSize), 0, 0);
      setPreview(result);
      setError("");
    } catch (e) {
      setPreview(null);
      setError(e.message);
    }
  }, [points, adjust, pixels]);

  function reset(next) {
    setError("");
    setPoints(next);
    setCursor(initial[next.length] || next[0]);
  }
  function mark(point) {
    if (points.length < 4) reset([...points, point]);
  }
  function click(e) {
    const bounds = e.currentTarget.getBoundingClientRect();
    mark([clamp((e.clientX - bounds.left) / bounds.width), clamp((e.clientY - bounds.top) / bounds.height)]);
  }
  function move(e) {
    const step = e.shiftKey ? 0.03 : 0.002;
    const directions = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowDown: [0, step], ArrowUp: [0, -step] };
    if (directions[e.key]) {
      e.preventDefault();
      setCursor(cursor.map((n, i) => clamp(n + directions[e.key][i])));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      mark(cursor);
    }
  }

  return (
    <dialog className={styles.camera} ref={dialog} onCancel={(e) => { e.preventDefault(); close(); }}
      aria-label="Read a photographed score">
      <div className={styles.spread}>
        <span aria-live="polite">{points.length < 4 ? "Mark " + labels[points.length] : "Check the square"}</span>
        <button type="button" onClick={close}>Cancel ×</button>
      </div>
      <div className={styles.contact} hidden={!!preview}>
        <canvas ref={canvas} tabIndex={0} onClick={click} onKeyDown={move} aria-label="Picture. Arrow keys move the crosshair. Shift moves faster. Enter marks a corner." />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map(([x, y]) => (x * 1000) + "," + (y * 1000)).join(" ")}
            fill="none" stroke="#f8cc60" strokeWidth="4" />
        </svg>
        {points.map(([x, y], i) => <b key={i} style={{ left: x * 100 + "%", top: y * 100 + "%" }}>{i + 1}</b>)}
        {points.length < 4 && <i aria-hidden="true" style={{ left: cursor[0] * 100 + "%", top: cursor[1] * 100 + "%" }}>+</i>}
      </div>
      <canvas className={styles.preview} hidden={!preview} width={imageSize} height={imageSize}
        ref={target} aria-label="Corrected square preview" />
      {error && <p role="alert">{error}</p>}
      {!preview && <p>Touch the four corners of the painted square clockwise, starting at the top left. Or move the crosshair with the arrow keys and press Enter.</p>}
      {preview && <label className={styles.check}>
        <input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} />
        Compensate for the light on the paper
      </label>}
      <div className={styles.files}>
        <button type="button" disabled={!points.length} onClick={() => reset(points.slice(0, -1))}>Undo corner</button>
        <button type="button" onClick={() => reset([])}>Start over</button>
        <button type="button" disabled={!preview} onClick={() => accept(preview)}>Use square →</button>
      </div>
    </dialog>
  );
}
