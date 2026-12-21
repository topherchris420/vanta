import { useEffect, useRef, useState } from "react";
import styles from "../../styles/Studio.module.css";
import lens from "../../lib/studio/lens";

const { FOCAL_LENGTHS, F_STOPS, distanceFromRing, distanceLabel, ringFromDistance, stopLabel } = lens;

// The hand camera: a lens, an aperture, a focus ring and a shutter. The
// visitor still looks around by dragging; a click on the picture focuses
// there. With Ultra the picture develops while the camera is held still, and
// the bar along the top of the controls says how far it has got.
export default function HandCamera({ apiRef, ultra, focusRef, onSaved, onClose }) {
  const [camera, setCamera] = useState(() => apiRef.current.setHandCamera({}));
  const [ev, setEv] = useState(() => apiRef.current.getLighting().compensation);
  const [taking, setTaking] = useState(false);
  const progressRef = useRef(null);
  const countRef = useRef(null);
  const closeRef = useRef(null);

  const change = (next) => setCamera(apiRef.current.setHandCamera(next));

  useEffect(() => {
    const scene = apiRef.current;
    scene.setHandCamera(camera);
    closeRef.current?.focus({ preventScroll: true });
    // Clicks on the picture arrive through the stage.
    focusRef.current = (x, y) => change({ focus: scene.distanceAt(x, y) });
    return () => {
      focusRef.current = null;
      scene.setHandCamera(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Four readings a second, written straight to the page: the count is not
  // worth a render of the studio's interface.
  useEffect(() => {
    if (!ultra) return undefined;
    const read = () => {
      const film = apiRef.current?.getExposureProgress();
      if (!film || !progressRef.current) return;
      progressRef.current.value = film.of ? film.samples / film.of : 0;
      countRef.current.textContent = film.samples >= film.of ? "Developed"
        : film.samples > 0 ? `Developing, ${film.samples} of ${film.of} samples` : "Hold still to develop";
    };
    read();
    const timer = window.setInterval(read, 250);
    return () => window.clearInterval(timer);
  }, [ultra, apiRef]);

  const take = async () => {
    setTaking(true);
    try {
      const blob = await apiRef.current.photograph();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "vanta-studio.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      onSaved(true);
    } catch (error) {
      console.warn("The photograph could not be saved.", error);
      onSaved(false);
    } finally {
      setTaking(false);
    }
  };

  return (
    <section className={styles.handCamera} aria-label="Camera">
      {ultra && (
        <div className={styles.handCameraFilm}>
          <progress ref={progressRef} max="1" value="0" aria-label="Exposure" />
          <span ref={countRef}>Hold still to develop</span>
        </div>
      )}
      <div className={styles.handCameraDials}>
        <label>
          <span>Lens</span>
          <select value={camera.focalLength} onChange={(event) => change({ focalLength: Number(event.target.value) })}>
            {FOCAL_LENGTHS.map((mm) => <option key={mm} value={mm}>{mm} mm</option>)}
          </select>
        </label>
        {ultra && (
          <label>
            <span>Aperture</span>
            <select value={camera.fStop} onChange={(event) => change({ fStop: Number(event.target.value) })}>
              {F_STOPS.map((stop) => <option key={stop} value={stop}>{stopLabel(stop)}</option>)}
            </select>
          </label>
        )}
        {ultra && (
          <label htmlFor="hand-camera-focus" data-off={camera.fStop === 0}>
            <span>Focus <output htmlFor="hand-camera-focus">{camera.fStop === 0 ? "" : distanceLabel(camera.focus)}</output></span>
            <input id="hand-camera-focus" type="range" min="0" max="100" step="0.5" value={ringFromDistance(camera.focus)} disabled={camera.fStop === 0}
              aria-valuetext={distanceLabel(camera.focus)}
              onChange={(event) => change({ focus: distanceFromRing(Number(event.target.value)) })} />
          </label>
        )}
        <label htmlFor="hand-camera-exposure">
          <span>Exposure <output htmlFor="hand-camera-exposure">{ev > 0 ? "+" : ""}{ev.toFixed(1)} EV</output></span>
          <input id="hand-camera-exposure" type="range" min="-3" max="3" step="0.1" value={ev} onChange={(event) => {
            const value = Number(event.target.value);
            apiRef.current.setExposureCompensation(value);
            setEv(value);
          }} />
        </label>
        <div className={styles.handCameraActions}>
          <button type="button" className={styles.primary} onClick={take} disabled={taking}>Save photograph</button>
          <button type="button" className={styles.hudButton} onClick={onClose} ref={closeRef} aria-keyshortcuts="Escape C">Put away</button>
        </div>
      </div>
      <p className={styles.handCameraHint}>
        {ultra
          ? camera.fStop === 0
            ? "Drag to frame the picture. Open the aperture to blur what is out of focus."
            : "Drag to frame the picture. Click what should be sharp."
          : "Drag to frame the picture. Ultra graphics, in Help, adds an aperture and a long exposure."}
      </p>
    </section>
  );
}
