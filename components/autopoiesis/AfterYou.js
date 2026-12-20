import { useEffect, useRef, useState } from "react";
import geometry from "../../lib/autopoiesis/folds";
import score from "../../lib/autopoiesis/afterYou";
import paper from "../../lib/autopoiesis/paper";
import pair from "../../lib/autopoiesis/pair";
import resonance from "../../lib/autopoiesis/resonance";
import { download, usePlayer } from "./player";
import { Transport, SaveTake, StudyName } from "./shared";
import CardFilm from "./CardFilm";
import Room from "./Room";
import Cards from "./Cards";
import Photograph from "./Photograph";
import styles from "../../styles/Autopoiesis.module.css";

const { shapes } = geometry;
const { makeEdition, inks, inlay } = paper;
const { pitch, hues, noteName, names, section, beats, tempo } = score;
const SIZE = 1800;
const count = (notes) => notes.filter(Boolean).length;
const describe = (note) => note ? hues[note.hue] + " · " + noteName(pitch(note)) : "Rest";
const numbered = (i) => "Fold " + String(i + 1).padStart(2, "0");
const outline = (p) => p.map((v) => v.join(",")).join(" ");
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clip = shapes.map((p) => {
  const u = p.map(([x]) => x), v = p.map(([, y]) => y);
  const x = Math.min(...u), y = Math.min(...v);
  const width = Math.max(...u) - x, height = Math.max(...v) - y;
  const coords = p.map(([a, b]) => (a - x) * 100 / width + "% " + (b - y) * 100 / height + "%").join(",");
  return {
    left: x / 10 + "%", top: y / 10 + "%", width: width / 10 + "%", height: height / 10 + "%",
    clipPath: "polygon(" + coords + ")",
  };
});

function photograph(image) {
  const page = document.createElement("canvas");
  page.width = page.height = SIZE;
  const g = page.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("Canvas unavailable");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, SIZE, SIZE);
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  const side = Math.min(w, h);
  g.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return g.getImageData(0, 0, SIZE, SIZE);
}

function display(canvas, image) {
  canvas.getContext("2d").putImageData(new ImageData(image.data, SIZE, SIZE), 0, 0);
}

function exportSide(sheet, filename) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  display(canvas, sheet.image);
  canvas.toBlob((blob) => {
    if (blob) download(blob, filename + ".png");
  }, "image/png");
}

export default function AfterYou({ assets, drawer, screening }) {
  const plate = useRef(null);
  const photo = useRef(null);
  const file = useRef(null);
  const camera = useRef(null);
  const [source, setSource] = useState(null);
  const keys = useRef([]);
  const edition = useRef(null);
  const side = useRef(0);
  const both = useRef(false);
  const [together, setTogether] = useState(false);
  const seat = useRef(0);
  const write = useRef(true);
  const request = useRef(0);
  const [ready, setReady] = useState(false);
  const [face, setFace] = useState(0);
  const [notes, setNotes] = useState(Array(10).fill(null));
  const [other, setOther] = useState(0);
  const [focus, setFocus] = useState(null);
  const [passage, setPassage] = useState(0);
  const [last, setLast] = useState(null);
  const [ink, setInk] = useState("");
  const [position, setPosition] = useState(0);
  const [connected, setConnected] = useState(true);
  const [status, setStatus] = useState("");
  const [custom, setCustom] = useState(false);
  const [expanded, setExpanded] = useState(false);

  function sheet() {
    return edition.current.sheets[side.current];
  }

  function refresh() {
    if (!plate.current || !edition.current) return;
    const current = sheet();
    display(plate.current, current.image);
    setNotes(current.notes.slice());
    setOther(count(edition.current.sheets[1 - side.current].notes));
  }

  function finish(chunk) {
    if (write.current) pair.finishBeat(chunk);
  }

  function couple(value) {
    both.current = value;
    setTogether(value);
  }

  const player = usePlayer({
    sources: { Mouth: assets.Mouth, Petiole: assets.Petiole },
    count: beats,
    seconds: tempo,
    make(voices) {
      const play = pair.performance(voices);
      let pending = null;
      return (beat) => {
        // Wait for the next beat before inking the preceding sound. Keep
        // its original side even if the listener turned the print meanwhile.
        finish(pending);
        pending = play(beat, edition.current.sheets, side.current, seat.current, both.current);
        return pending;
      };
    },
    onFrame(chunk, beat) {
      setPassage(Math.floor(beat / 5));
      if (!reduced()) {
        refresh();
        setLast(chunk.sheet === sheet() ? chunk.mark : null);
      }
    },
    onEnd(chunk) {
      finish(chunk);
      setLast(null);
      refresh();
    },
  });

  const pause = player.pause;
  useEffect(() => {
    if (screening) {
      pause();
      setExpanded(false);
    }
  }, [screening, pause]);

  function install(image, imported, corrected = false) {
    const pixels = corrected ? image : photograph(image);
    const returning = imported && side.current === 1 && edition.current;
    const next = returning ? edition.current : makeEdition(pixels);
    player.stop();
    if (returning) {
      next.receive(pixels);
    } else {
      edition.current = next;
      side.current = 0;
      setFace(0);
    }
    couple(false);
    setFocus(null);
    setLast(null);
    setPassage(0);
    setInk("");
    setCustom(imported);
    setReady(true);
    refresh();
    setStatus(returning ? "Replaced B. Your first side is intact." : corrected ? "Photograph read locally." : imported ? "Image read locally. Only the center square is used." : "");
  }

  function original() {
    if (!photo.current?.naturalWidth) return;
    try {
      install(photo.current, false);
    } catch {
      setStatus("The reader needs a browser with a 2D canvas. The printed portrait is still here.");
    }
  }

  useEffect(() => {
    const stored = drawer.current.pair;
    if (stored && !edition.current) {
      edition.current = stored.edition;
      side.current = stored.face;
      setFace(stored.face);
      setCustom(stored.custom);
      couple(stored.together);
      move(stored.position);
      write.current = stored.connected;
      setConnected(stored.connected);
      setReady(true);
      setStatus(drawer.current.loan?.receipt || "Both prints are where you left them.");
      refresh();
    } else if (photo.current?.complete && !edition.current) original();
    drawer.current.loan = null;
    return () => { request.current++; };
  }, []);

  useEffect(() => {
    if (ready) drawer.current.pair = { edition: edition.current, face, connected, custom, position, together };
  }, [drawer, ready, notes, face, connected, custom, position, together]);

  function lend() {
    const page = sheet();
    const loan = {
      gaps: page.notes.map((n) => !n),
      receive(portrait, attacks) {
        const indices = inlay(page, photograph(portrait), attacks, resonance.palette);
        loan.receipt = indices.length
          ? "VIII filled " + (indices.length === 1 ? "fold " : "folds ") + indices.map((i) => i + 1).join(", ") + "."
          : "The returning ink was too light to sound.";
      },
    };
    drawer.current.loan = loan;
    location.hash = "viii";
  }

  useEffect(() => {
    if (player.state === "paused") {
      setLast(null);
      refresh();
    }
  }, [player.state]);

  function reset() {
    request.current++;
    seat.current = 0;
    setPosition(0);
    write.current = true;
    setConnected(true);
    original();
  }

  async function openFile(event, corners = false) {
    const blob = event.target.files?.[0];
    event.target.value = "";
    if (!blob) return;
    const id = ++request.current;
    if (!["image/png", "image/jpeg", "image/webp"].includes(blob.type) || blob.size > 32 * 1024 * 1024) {
      setStatus("Choose a PNG, JPEG or WebP up to 32 MB. Your sheet is unchanged.");
      return;
    }
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (request.current !== id) return;
      if (corners) {
        player.pause();
        setSource(image);
      } else install(image, true);
    } catch {
      if (request.current === id) setStatus("I couldn’t read that picture. Try a PNG, JPEG or WebP.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function press(i) {
    if (!edition.current) return;
    const note = sheet().notes[i];
    const back = edition.current.sheets[1 - side.current].notes[9 - i];
    if (ink) {
      edition.current.rub(i, side.current, ink);
      setStatus(numbered(i) + " · " + describe(sheet().notes[i]));
    } else if (!note && !back) {
      setStatus("Both sides are empty here. Choose ink below to paint a note.");
    } else {
      edition.current.pass(i, side.current);
      setStatus(numbered(i) + (note && back ? " exchanged." : note ? " given." : " returned."));
    }
    setLast(null);
    refresh();
  }

  // Use the same operation as a visitor passing five notes by hand.
  function divide() {
    for (const i of [0, 2, 4, 5, 9]) edition.current.pass(i, 0);
    couple(true);
    setLast(null);
    setInk("");
    setFocus(null);
    setStatus("Five notes each. Turn over at any time to see the reply.");
    refresh();
  }

  function turn() {
    if (!edition.current) return;
    side.current = 1 - side.current;
    setFace(side.current);
    setFocus(null);
    setLast(null);
    setStatus("");
    refresh();
  }

  function move(x) {
    seat.current = Math.min(1, Math.max(-1, x));
    setPosition(seat.current);
  }

  function travel(event, i) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    keys.current[(i + step + shapes.length) % shapes.length]?.focus();
  }

  const active = count(notes);
  const quiet = ready && !active && !(together && other);
  const sideLabel = face ? "For you" : "Here";
  const otherLabel = face ? "Here" : "For you";
  const instruction = quiet ? (other ? "This side is quiet. Touch a pale fold to bring its sound here." :
    "Both sides are quiet. Choose an ink and touch a fold.")
    : together ? "The two sides play half a beat apart. Each voice leaves its color on the other person’s paper."
    : face ? "These are the notes you gave away. Save this side for the next listener."
      : "Touch a fold to give away its note. Turn the sheet to hear what the next listener receives.";

  return (
    <>
    {screening && <CardFilm />}
    <section className={styles.work} aria-label="After You" style={screening ? { display: "none" } : undefined}>
      <div className={styles.image}>
        <div className={styles.square} role="group" aria-label="Ten playable folds. Use the arrow keys to move between them.">
          <img ref={photo} className={styles.plate} src={assets.image} width="1800" height="1800"
            alt={ready ? "" : "Two faces, blue and red, meet at a flower folded from ten slips of painted paper."}
            onLoad={() => { if (!edition.current && !drawer.current.pair) original(); }}
            onError={() => setStatus("The opening print could not be loaded. You can open a picture below.")} />
          <canvas ref={plate} width={SIZE} height={SIZE} className={styles.plate} role="img"
            aria-label={custom ? "Your image read through the ten central folds" :
              "One sitter upright and one inverted. Between their eyes, an angular flower in ochre, green, red and blue."} />
          {ready && (
            <>
              <svg className={styles.overlay} viewBox="0 0 1000 1000" aria-hidden="true">
                {shapes.map((points, i) => <polygon
                  key={i} points={outline(points)}
                  data-empty={!notes[i]} data-current={last?.source === i} data-selected={focus === i}
                />)}
              </svg>
              {shapes.map((_, i) => <button
                type="button" key={i} ref={(el) => { keys.current[i] = el; }} style={clip[i]}
                className={styles.fold}
                aria-label={numbered(i) + ", " + describe(notes[i]) + ". " + (ink ? "Paint " + ink
                  : edition.current.sheets[1 - face].notes[9 - i]
                    ? (notes[i] ? "Exchange notes" : "Take note")
                    : (notes[i] ? "Give note" : "Empty on both sides. Choose ink first"))}
                onPointerEnter={(event) => { if (event.pointerType === "mouse") setFocus(i); }}
                onPointerLeave={() => setFocus(null)}
                onFocus={() => setFocus(i)} onBlur={() => setFocus(null)}
                onKeyDown={(e) => travel(e, i)}
                onClick={() => press(i)}
              />)}
            </>
          )}
        </div>
        <div className={styles.caption}>
          <span>{focus !== null ? numbered(focus) + " · " + describe(notes[focus])
            : ready ? sideLabel + " " + active + " / " + otherLabel + " " + other : "After You"}</span>
          <button type="button" disabled={!ready} onClick={() => setExpanded(true)}>
            Enter room <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>
      <article className={styles.controls}>
        <StudyName number="IX">After <em>You</em></StudyName>
        <p className={styles.intro}>{ink ? "Touch any fold to rub in " + ink + ". Choose Give to pass it on." : instruction}</p>
        <Transport player={player} disabled={!ready || quiet} reset={reset}
          name={player.state === "done" ? "The print remains" : names[section(passage)]}>
          <span>{together ? "Duet · A + B" : sideLabel + " · " + (face ? "B" : "A")}</span>
        </Transport>
        <div className={styles.transfer}>
          <button type="button" className={styles.turn} disabled={!ready} onClick={turn}>
            <svg aria-hidden="true" viewBox="0 0 27 24" fill="none" stroke="currentColor" strokeWidth="1.45" width="26" height="22">
              <path d="M5 9V3h16v6M5 15v6h16v-6M8 8l-4 4 4 4M4 12h15c8 0 8-7 4-7" />
            </svg> Turn over
          </button>
          {face === 0 && active === 10 && !other && !together
            ? <button type="button" className={styles.divide} onClick={divide}>Make a duet</button>
            : <span>{otherLabel} · {other} {other === 1 ? "note" : "notes"}</span>}
        </div>
        {(together || (other > 0 && active > 0)) && (
          <label className={styles.check}>
            <input type="checkbox" checked={together} onChange={(e) => couple(e.target.checked)} />
            Hear both sides
          </label>
        )}
        <div className={styles.files}>
          <button type="button" disabled={!ready}
            onClick={() => exportSide(sheet(), face ? "After-You-B" : "After-You-A")}>Save this side ↓</button>
          <button type="button" onClick={() => file.current?.click()}>Open image ↑</button>
          <input type="file" accept="image/png,image/jpeg,image/webp" ref={file}
            hidden onChange={openFile} aria-label="Open a score or picture" />
          <SaveTake player={player} title="After You" />
          {assets.walk && <a href="#ix-film">Watch film ↗</a>}
        </div>
        <div className={styles.status} role="status">{status}</div>
        {ready && active > 0 && active < 10 && (
          <details className={styles.details}>
            <summary>Lend the gaps to VIII</summary>
            <p>Each empty fold catches a quarter-second of attacks in <em>Borrowed Consonants</em>. Only a note that goes unheard there can bring back a piece of the other portrait.</p>
            <p>Both cards will wait here. Save any take you want to keep before you leave.</p>
            <div className={styles.files}>
              <button type="button" onClick={lend}>Take {10 - active} {active === 9 ? "gap" : "gaps"} to VIII →</button>
            </div>
          </details>
        )}
        <details className={styles.details} onToggle={(e) => { if (!e.currentTarget.open) setInk(""); }}>
          <summary>Ink &amp; listening position</summary>
          <div className={styles.palette} role="group" aria-label="Choose an ink or give a note">
            <button type="button" aria-pressed={!ink} onClick={() => setInk("")}>Give</button>
            {Object.keys(inks).filter((key) => key !== "paper").map((key) => (
              <button key={key} type="button" aria-label={key} title={key} aria-pressed={key === ink} onClick={() => setInk(key)}>
                <i style={{ background: "rgb(" + inks[key].join(",") + ")" }} />
              </button>
            ))}
          </div>
          <label className={styles.spread} htmlFor="seat">Walk across the room <span>{position === 0 ? "Center" : position < 0 ? "Left" : "Right"}</span></label>
          <input id="seat" type="range" min="-100" max="100" value={Math.round(position * 100)} onChange={(e) => move(Number(e.target.value) / 100)} />
          <label className={styles.check}><input type="checkbox" checked={connected}
            onChange={(e) => { write.current = e.target.checked; setConnected(write.current); }} />
            Let sound mark the paper
          </label>
        </details>
        <details className={styles.details}>
          <summary>Paper cards &amp; photographs</summary>
          <p>Open a photo on A to start a new pair. Turn over and open a second on B to hear both together.</p>
          <p>Print the two sides together. Cut down the middle and give one away. Draw on the square, then photograph it and mark its four corners. The light on the page can change the tune.</p>
          <div className={styles.files}>
            <button type="button" disabled={!ready} onClick={() => { player.pause(); window.print(); }}>Print two cards</button>
            <button type="button" onClick={() => camera.current?.click()}>Read a photograph</button>
            <input type="file" accept="image/png,image/jpeg,image/webp" ref={camera} hidden
              onChange={(e) => openFile(e, true)} aria-label="Photograph of a print" />
          </div>
        </details>
        <details className={styles.details}>
          <summary>How to pass a score</summary>
          <p>Choose <em>Make a duet</em> to send folds 1, 3, 5, 6 and 10 to the second player in one gesture. Listen at 0:30 for what the two players make together.</p>
          <p>Try giving away the green and gold folds. Each goes quiet here. Turn over and listen from the other side. Touch a bare fold to take its note back. When both sides have ink, they trade places.</p>
          <p>Save either side as a PNG. The next listener can open it here and hear the ink in the picture. They can paint over it, turn it again and leave a different part for you.</p>
          <p>To play a duet, open the first picture on A, turn over, then open the second on B. Choose <em>Hear both sides</em>. With the return on, each player can only mark the other’s sheet.</p>
          <p>Opening an image on A starts a new pair. On B it replaces B alone. Each side accepts PNG, JPEG or WebP. The reader uses the center square and keeps pictures on this device. Reset brings back the original portrait.</p>
          <p>Color sets pitch. Five bands of ink shape the note. Each beat can stain another fold. Pause to save the take so far, or wait for the ending. Play again reads the changed page.</p>
        </details>
      </article>
      {ready && <Cards edition={edition} />}
      {source && <Photograph source={source} close={() => setSource(null)} accept={(corrected) => {
        install(corrected, true, true);
        setSource(null);
      }} />}
      {expanded && <Room
        sheet={sheet()} stage={plate.current} face={face} position={position} move={move} press={press}
        exit={() => setExpanded(false)} player={player} turn={turn} quiet={quiet} mark={last}
        sideLabel={together ? "Duet" : sideLabel} active={active} ink={ink}
      />}
    </section>
    </>
  );
}
