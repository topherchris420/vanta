import { useEffect, useRef, useState } from "react";
import styles from "../../styles/Studio.module.css";
import lens from "../../lib/studio/lens";
import cameraStudy from "../../lib/studio/cameraStudy";

const { FOCAL_LENGTHS, F_STOPS, distanceFromRing, distanceLabel, ringFromDistance, stopLabel } = lens;

// The hand camera: a lens, an aperture, a focus ring and a shutter. The
// visitor still looks around by dragging; a click on the picture focuses
// there. With Ultra the picture develops while the camera is held still, and
// the bar along the top of the controls says how far it has got.
export default function HandCamera({ apiRef, ultra, focusRef, onSaved, onClose }) {
  const [camera, setCamera] = useState(() => apiRef.current.setHandCamera({}));
  const [ev, setEv] = useState(() => apiRef.current.getLighting().compensation);
  const [taking, setTaking] = useState(false);
  const [includeStudy, setIncludeStudy] = useState(false);
  const [reading, setReading] = useState(false);
  const [pending, setPending] = useState(null);
  const [studyStatus, setStudyStatus] = useState("");
  const fileRef = useRef(null);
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
      // Capture the selected controls at the shutter, before asynchronous PNG conversion.
      const record = includeStudy ? cameraStudy.createStudy(camera, ev, ultra) : null;
      let blob = await apiRef.current.photograph();
      if (record) {
        if (blob.size > cameraStudy.MAX_PNG_BYTES - 1024) throw new Error("The photograph is too large for a camera study.");
        const bytes = cameraStudy.stampStudy(new Uint8Array(await blob.arrayBuffer()), record);
        blob = new Blob([bytes], { type: "image/png" });
      }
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

  const openStudy = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPending(null);
    setStudyStatus("");
    setReading(true);
    try {
      if (file.size > cameraStudy.MAX_PNG_BYTES) throw new Error("Choose a PNG photograph under 64 MB.");
      const record = cameraStudy.readStudy(new Uint8Array(await file.arrayBuffer()));
      setPending(record);
      setStudyStatus("Camera study read. Review the settings before applying.");
    } catch (error) {
      setStudyStatus(error.message || "This photograph could not be read.");
    } finally {
      setReading(false);
    }
  };

  const applyStudy = () => {
    if (!pending || !cameraStudy.canApplyStudy(pending, ultra)) return;
    change({ focalLength: pending.focalLength, fStop: pending.fStop, focus: pending.focus });
    apiRef.current.setExposureCompensation(pending.exposure);
    setEv(pending.exposure);
    setPending(null);
    setStudyStatus("Camera settings applied. Frame your own picture.");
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
      <details className={styles.handCameraStudy}>
        <summary>Camera study</summary>
        <div className={styles.handCameraStudyControls}>
          <label><input type="checkbox" checked={includeStudy} disabled={taking} onChange={(event) => setIncludeStudy(event.target.checked)} /> Include settings in the PNG</label>
          <button type="button" className={styles.hudButton} disabled={taking || reading} onClick={() => fileRef.current?.click()}>Read camera study</button>
          <input ref={fileRef} type="file" accept="image/png,.png" hidden onChange={openStudy} />
        </div>
        <p>Save and reopen lens, aperture, focus and exposure settings. The room, viewpoint and light are not recorded. Files stay on your device; image editors may strip the record.</p>
        {pending && <div className={styles.handCameraStudyControls}>
          <span>{pending.focalLength} mm · {stopLabel(pending.fStop)} · {distanceLabel(pending.focus)} · {pending.exposure.toFixed(1)} EV</span>
          <button type="button" className={styles.hudButton} disabled={taking || !cameraStudy.canApplyStudy(pending, ultra)} onClick={applyStudy}>Apply settings</button>
          <button type="button" className={styles.hudButton} onClick={() => { setPending(null); setStudyStatus("Camera study dismissed. Settings unchanged."); }}>Dismiss study</button>
          {!cameraStudy.canApplyStudy(pending, ultra) && <span>Open aperture requires Ultra. Switch tiers yourself before reopening.</span>}
        </div>}
        <p role="status" aria-live="polite">{studyStatus}</p>
      </details>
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
