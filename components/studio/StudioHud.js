import { useEffect, useRef, useState } from "react";
import styles from "../../styles/Studio.module.css";
import HorizonMark from "../HorizonMark";

// Project the prompt when the camera moves or its label changes. A still
// view needs no second animation loop, and walking never re-renders React.
// Four corner marks frame the thing in reach, the way a viewfinder does.
// They are decoration: hidden from assistive technology, and they never take
// the pointer.
function AnchoredPrompt({ apiRef, label, onInteract, touch }) {
  const anchorRef = useRef(null);
  const frameRef = useRef(null);
  useEffect(() => {
    const scene = apiRef.current;
    const tick = () => {
      const element = anchorRef.current;
      const point = scene?.projectTarget();
      const box = scene?.projectTargetBox();
      if (element && point) {
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        // Chrisw stands left of centre. Keep the prompt clear of his
        // shoulder until the camera retracts into first person.
        const left = point.overShoulder ? point.x + 12 : point.x - width / 2;
        const x = Math.min(Math.max(left, 12), point.width - width - 12);
        const below = box ? Math.min(box.bottom + 10, point.y + point.height * 0.17) : point.y + 32;
        const y = Math.min(Math.max(below, 84), point.height - height - 20);
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        element.dataset.placed = "true";
      } else if (element) {
        element.dataset.placed = "false";
      }
      const brackets = frameRef.current;
      if (brackets) {
        if (box) {
          const pad = 10;
          const left = Math.max(box.left - pad, 8);
          const top = Math.max(box.top - pad, 8);
          const right = Math.min(box.right + pad, box.width - 8);
          const bottom = Math.min(box.bottom + pad, box.height - 8);
          const w = Math.max(right - left, 36);
          const h = Math.max(bottom - top, 36);
          brackets.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
          brackets.style.width = `${w.toFixed(1)}px`;
          brackets.style.height = `${h.toFixed(1)}px`;
          brackets.dataset.placed = "true";
        } else {
          brackets.dataset.placed = "false";
        }
      }
    };
    const observer = new ResizeObserver(tick);
    observer.observe(anchorRef.current);
    const unsubscribe = scene?.watchTarget(tick);
    return () => {
      observer.disconnect();
      unsubscribe?.();
    };
  }, [apiRef]);
  return (
    <>
      <div ref={frameRef} className={styles.inspectFrame} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <div ref={anchorRef} className={styles.promptAnchor}>
        <button type="button" className={styles.prompt} onClick={onInteract}>
          {!touch && <kbd>E</kbd>}
          <span>{label}</span>
        </button>
      </div>
    </>
  );
}

// The ridge across the lake stands four degrees up where the sun goes down.
const sunPlace = (height) => {
  const degrees = Math.abs(Math.round(height));
  if (height < -0.25) return `${degrees}° below the horizon`;
  return height < 4 ? `${degrees}° up, behind the ridge` : `${degrees}° up`;
};

// The scene keeps these choices when Help closes or the graphics tier
// changes. Read back the current values when reopening the controls.
function LightingControls({ apiRef }) {
  const scene = apiRef.current;
  const [ev, setEv] = useState(() => scene.getLighting().compensation);
  const [indirect, setIndirect] = useState(() => scene.getLighting().indirect);
  const [sun, setSun] = useState(() => scene.getLighting().sun);
  const adjust = (value) => {
    scene.setExposureCompensation(value);
    setEv(value);
  };
  const moveSun = (value) => {
    scene.setSunHeight(value);
    setSun(scene.getLighting().sun);
  };
  return (
    <>
      <div className={styles.control}>
        <label htmlFor="studio-indirect">Diffuse lighting</label>
        <select id="studio-indirect" value={indirect ? "global" : "direct"} onChange={event => {
          const enabled = event.target.value === "global";
          scene.setIndirect(enabled);
          setIndirect(enabled);
        }}>
          <option value="global">Global illumination</option>
          <option value="direct">Direct only</option>
        </select>
      </div>
      <div className={styles.control}>
        <label htmlFor="studio-ev">
          Exposure
          <output htmlFor="studio-ev">{ev > 0 ? "+" : ""}{ev.toFixed(2)} EV</output>
        </label>
        <input type="range" id="studio-ev" min="-3" max="3" step="0.25" value={ev}
          onChange={event => adjust(Number(event.target.value))} />
        {ev !== 0 && <button type="button" className={styles.textButton} onClick={() => adjust(0)}>Reset exposure</button>}
      </div>
      {sun && !sun.night && (
        <div className={styles.control}>
          <label htmlFor="studio-sun">
            Sun
            <output htmlFor="studio-sun">{sunPlace(sun.height)}</output>
          </label>
          <input type="range" id="studio-sun" min={sun.lowest} max={sun.highest} step="0.5" value={sun.height}
            aria-valuetext={sunPlace(sun.height)} onChange={event => moveSun(Number(event.target.value))} />
          {sun.moved && <button type="button" className={styles.textButton} onClick={() => moveSun(null)}>Reset sun</button>}
        </div>
      )}
    </>
  );
}

const TIER_OPTIONS = [
  { value: "auto", label: "Auto" },
  // Obscura, the studio's own WebGPU engine. Offered only where it can run.
  { value: "ultra", label: "Ultra (live light, WebGPU)", webgpu: true },
  { value: "high", label: "High" },
  { value: "medium", label: "Balanced" },
  { value: "low", label: "Light" },
];

// Where you are, what you can use, and the few controls that are always
// within reach. The room readout mirrors the home page's console.
export default function StudioHud({
  zone,
  chord,
  target,
  interactLabel,
  onInteract,
  mobileVoices,
  onMobileNote,
  lightControl,
  soundControl,
  discoveries,
  totalDiscoveries,
  panels,
  onToggle,
  indexButtonRef,
  tierChoice,
  onTier,
  webgpu = false,
  avatarView,
  onAvatarView,
  touch,
  showPrompt,
  mouseLook,
  canMap = true,
  onCamera,
  apiRef,
}) {
  if (showPrompt && mouseLook) {
    return target ? <p className={styles.mousePrompt}><kbd>E</kbd> {interactLabel}</p> : null;
  }
  const tuned = zone?.kind === "channel";
  return (
    <>
      <header className={styles.hudTop}>
        <a href="/" className={styles.hudBrand} aria-label="Leave the studio for the portfolio page">
          <HorizonMark className={styles.hudMark} />
          <span>Vanta</span>
        </a>
        <p className={styles.hudReadout} data-tuned={tuned ? "true" : "false"} data-chord={chord ? "true" : "false"}>
          {chord ? (
            <>
              <span className={styles.hudNumber}>∿</span>
              <span>{chord.name}</span>
              <span className={styles.hudFrequency}>
                {chord.channelIds.length} {chord.channelIds.length === 1 ? "note" : "notes"}
              </span>
            </>
          ) : tuned ? (
            <>
              <span className={styles.hudNumber}>{zone.number}</span>
              <span>{zone.name}</span>
              <span className={styles.hudFrequency}>
                {zone.note} · {zone.frequency.toFixed(2)} Hz
              </span>
            </>
          ) : (
            <>
              <span className={styles.hudNumber}>00</span>
              <span>{zone?.name ?? "The Hall"}</span>
              <span className={styles.hudFrequency}>Standby</span>
            </>
          )}
        </p>
        {canMap && showPrompt && (
          <button type="button" className={styles.viewSwitch} onClick={() => onAvatarView(!avatarView)}
            aria-pressed={!avatarView} aria-label="First-person view" aria-keyshortcuts="V"
            title={avatarView ? "Look through Chrisw’s eyes (V)" : "Follow Chrisw (V)"}>
            <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
              <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
              <circle cx="12" cy="12" r="3.2" fill={avatarView ? "none" : "currentColor"} />
            </svg>
            <span>First person</span>
          </button>
        )}
        <div className={styles.hudControls}>
          {lightControl}
          {soundControl}
          {canMap && showPrompt && (
            <button type="button" className={styles.hudButton} data-optional="" aria-keyshortcuts="C" onClick={onCamera}>
              Camera
            </button>
          )}
          {canMap && (
            <button type="button" className={styles.hudButton} aria-haspopup="dialog" aria-keyshortcuts="M" aria-pressed={panels.map} onClick={() => onToggle("map")}>
              Map
            </button>
          )}
          <button
            type="button"
            className={styles.hudButton}
            ref={indexButtonRef}
            aria-pressed={panels.index}
            aria-controls="studio-index"
            onClick={() => onToggle("index")}
          >
            Index
          </button>
          <button type="button" className={styles.hudButton} aria-pressed={panels.help} onClick={() => onToggle("help")}>
            Help
          </button>
        </div>
      </header>

      {mobileVoices && (
        <div className={styles.mobileKeys} role="group" aria-label="Play the hanging mobile">
          <span>Play the mobile</span>
          {mobileVoices.map(({ id, note, frequency }, i) => (
            <button type="button" key={id} onClick={() => onMobileNote(id)}
              title={note + " · " + frequency + " Hz · " + (i + 1)}
              aria-label={"Play " + note + " on the mobile"}
              aria-keyshortcuts={String(i + 1)}
              data-lit={chord?.channelIds.includes(id) || false}>
              {note}
            </button>
          ))}
        </div>
      )}

      {showPrompt && target && (
        <AnchoredPrompt apiRef={apiRef} label={interactLabel} onInteract={onInteract} touch={touch} />
      )}

      <button
        type="button"
        className={styles.found}
        aria-pressed={panels.found}
        onClick={() => onToggle("found")}
      >
        <span className={styles.foundCount}>
          {discoveries.size}/{totalDiscoveries}
        </span>{" "}
        found
      </button>

      {panels.help && (
        <section className={styles.helpCard} aria-labelledby="help-title">
          <h2 id="help-title">Getting around</h2>
          <dl>
            <div><dt>Walk</dt><dd>Use WASD or arrows. Hold Shift to hurry. On a phone, use the pad.</dd></div>
            {!touch && <div><dt>Light</dt><dd>Press G while walking to compare direct lighting with global illumination.</dd></div>}
            <div><dt>Look</dt><dd>Drag to look around. Press V or use the eye to switch views.</dd></div>
            {canMap && !touch && (
              <div><dt>Mouse</dt><dd>While walking, press L to hide the controls and look freely. Click at the centre dot to use an object. Escape releases the mouse.</dd></div>
            )}
            {canMap && <div><dt>Camera</dt><dd>Press C to take a photograph. Choose a lens and drag to frame it. With Ultra graphics, open the aperture, click what should be sharp and hold still while the picture develops.</dd></div>}
            <div><dt>Use</dt><dd>Click or tap what you want, or press E for what is in front of you.</dd></div>
            <div><dt>Play</dt><dd>In the Hall, tap a hanging shape or press 1 to 5. Watch the monitor and the two wall displays. Turn sound on to hear it.</dd></div>
            <div><dt>Leave</dt><dd>Escape, or Back to the studio, always returns you to your feet.</dd></div>
            <div><dt>Lost?</dt><dd>Press M for the map, or open the index for a list of objects.</dd></div>
          </dl>
          {canMap && <div className={styles.control}>
            <label htmlFor="studio-view">Walking view</label>
            <select id="studio-view" value={avatarView ? "avatar" : "eyes"} onChange={(event) => onAvatarView(event.target.value === "avatar")}>
              <option value="avatar">Over Chrisw’s shoulder</option>
              <option value="eyes">Through Chrisw’s eyes</option>
            </select>
          </div>}
          <div className={styles.control}>
            <label htmlFor="studio-quality">
              Graphics
              {canMap && <output>{apiRef.current.getLighting().hdr ? "Metered HDR" : "Fixed exposure"}</output>}
            </label>
            <select id="studio-quality" value={tierChoice} onChange={(event) => onTier(event.target.value)}>
              {TIER_OPTIONS.filter((option) => !option.webgpu || webgpu).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {canMap && <LightingControls apiRef={apiRef} />}
          <button type="button" className={styles.textButton} onClick={() => onToggle("help")}>
            Close
          </button>
        </section>
      )}
    </>
  );
}
