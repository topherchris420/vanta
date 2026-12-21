import { useCallback, useEffect, useRef, useState } from "react";
import art from "../../lib/autopoiesis/woodcut";
import codec from "../../lib/autopoiesis/difference";
import score from "../../lib/autopoiesis/stringScore";
import writing from "../../lib/autopoiesis/byHand";
import monitor from "../../lib/autopoiesis/listening";
import proof from "../../lib/autopoiesis/movingProof";
import { usePlayer, download } from "./player";
import Screening from "./Screening";
import { StudyName, Transport, SaveTake, Listen } from "./shared";
import styles from "../../styles/Autopoiesis.module.css";
import cut from "../../styles/FifthString.module.css";

const { home, titles, descriptions, couplets, readPrint, strike, impression } = art;
const { MAX_FILE, COUNT, SECONDS, SIZE, limit, readWave } = codec;
const { modes, listening } = monitor;
const numbers = ["I", "II", "III", "IV", "V"];
const paper = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 1200;
  return c;
};

async function prepare(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const page = paper();
  page.width = page.height = 1440;
  const g = page.getContext("2d");
  g.fillStyle = "#f4e5c5";
  g.fillRect(0,0,1440,1440);
  const scale = Math.min(1440/img.width,1440/img.height);
  const x = img.width*scale, y = img.height*scale;
  g.drawImage(img,(1440-x)/2,(1440-y)/2,x,y);
  return { page, ink: readPrint(g.getImageData(0,0,1440,1440)) };
}

function fromInk(ink) {
  const page = paper();
  impression(page,ink);
  return { page, ink, changed: true };
}

function save(canvas, name) {
  canvas.toBlob((b) => b && download(b, name+".png"), "image/png");
}

export default function FifthString({ assets, drawer, screening }) {
  const face = useRef(null), desk = useRef(null), file = useRef(null), button = useRef(null);
  const plain = useRef(false), hand = useRef(home), ears = useRef(0);
  const run = useRef(null), at = useRef(0);
  const originals = useRef(null), book = useRef(null);
  const begun = useRef(null), alive = useRef(false);
  const [page,setPage] = useState(0);
  const [mode,setMode] = useState(0);
  const [message,setMessage] = useState("");
  const [loaded,setLoaded] = useState(false);
  const [issue,setIssue] = useState(false);
  const [retry,setRetry] = useState(0);
  const [holding,setHolding] = useState(false);
  const [returning,setReturning] = useState(false);
  const [reading,setReading] = useState(false);
  const [wide,setWide] = useState(false);
  const [showSource,setShowSource] = useState(false);
  const [moved,setMoved] = useState(false);
  const show = useRef(false);
  const [caption,setCaption] = useState("");
  const [wave,setWave] = useState(false);
  const pen = useRef(null), draft = useRef(null), last = useRef(null);
  const [drawing,setDrawing] = useState(false);
  const [drawn,setDrawn] = useState(false);
  if (!draft.current) draft.current = writing.outline();

  const paint = useCallback((clean = false) => {
    const g = face.current?.getContext("2d");
    const src = book.current?.[at.current];
    if (!g || !src) return;
    const state = run.current;
    const heard = state?.proofs[at.current];
    const frac = heard ? heard.count/SIZE : -1;
    const now = state?.last;
    const end = state?.done || frac===1;
    proof.drawPage(g,src.page,heard?.paper,show.current ? -1 : frac,hand.current,
      now?.impulse ?? 0, clean || show.current || (plain.current && !state?.dragging) || end || pen.current);
    if (!show.current && !end) {
      writing.sketch(face.current,draft.current[at.current],heard?.count || 0);
    }
  }, []);

  const select = useCallback(n => {
    at.current = n;
    last.current=null;
    setDrawn(draft.current[n].some(Boolean));
    setPage(n);
    const src = book.current?.[n];
    setCaption(src?.changed ? "Your impression" : titles[n]);
    paint();
  }, [paint]);

  const silence = useCallback(() => {
    pen.current?.close();
    pen.current=null;
    last.current=null;
    setDrawing(false);
    hand.current=home;
    paint();
  }, [paint]);
  useEffect(() => {
    const pausePen = () => { if (document.hidden && pen.current) silence(); };
    document.addEventListener("visibilitychange",pausePen);
    return () => {
      pen.current?.close();
      pen.current=null;
      document.removeEventListener("visibilitychange",pausePen);
    };
  },[silence]);

  useEffect(() => {
    let mounted = true;
    alive.current = true;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const quiet = () => { plain.current = media.matches; paint(); };
    quiet();
    media.addEventListener("change",quiet);
    Promise.all(assets.prints.map(prepare)).then(pages => {
      if (!mounted) return;
      originals.current = pages;
      const last = drawer.current.string;
      book.current = last ? last.map((ink,i) => ink ? fromInk(ink) : pages[i]) : pages;
      setReturning(Boolean(last));
      select(0);
      setIssue(false);
      setLoaded(true);
    }).catch(() => { if (mounted) setIssue(true); });
    return () => {
      mounted = false;
      alive.current = false;
      media.removeEventListener("change",quiet);
    };
  }, [assets,drawer,paint,retry,select]);

  const make = (voices) => {
    const source = book.current.map(sheet => sheet.ink);
    if (pen.current) silence();
    const render = score.perform(voices,source,i => {
      const path = draft.current[Math.floor(i/SIZE)];
      return hand.current===home ? path[i%SIZE] || home : hand.current;
    });
    run.current = { proofs: [], queue: [], last: null, done: false };
    setMessage("");
    setWave(false);
    show.current = false;
    setShowSource(false);
    return (i) => {
      const chunk = render(i);
      run.current.queue.push(chunk);
      return chunk;
    };
  };

  function onFrame(chunk, i) {
    const current = run.current;
    // Catch up even if the browser skipped a paint.
    while (current.queue.length && current.queue[0].page*SIZE+current.queue[0].x<=i) {
      const next = current.queue.shift();
      const p = current.proofs[next.page] ??= { paper: paper(), count: 0, ink: codec.sheet() };
      strike(p.paper.getContext("2d"),next.line,next.x,p.paper.width);
      codec.cut(p.ink,next.x).set(next.line);
      p.count = next.x+1;
    }
    current.last = chunk;
    if (chunk.page!==at.current) select(chunk.page);
    else paint();
  }
  const player = usePlayer({
    sources: { Rosin: assets.Rosin }, make, count: COUNT, seconds: SECONDS,
    onFrame, monitor: ctx => listening(ctx,ears.current),
    onEnd: () => {
      run.current.done = true;
      setWave(true);
      paint(true);
      setMessage("Five impressions in the stereo take. Save it or play the prints it left.");
    },
  });
  const pause = player.pause;
  useEffect(() => {
    if (!screening) return;
    pause();
    if (pen.current) silence();
    setWide(false);
  }, [screening, pause, silence]);

  const playing = player.state==="running";
  const busy = playing || player.state==="loading";
  const locked = busy || player.state==="paused" || reading;
  const choose = (v) => { ears.current = v; setMode(v); player.listen(v); };

  function steer(x,y) {
    hand.current = { x: limit(x,0.018,0.982), y: limit(y,0.018,0.982) };
    if (pen.current) {
      const n = at.current;
      writing.trace(draft.current[n],hand.current,last.current);
      last.current=hand.current;
      pen.current.play(book.current[n].ink,hand.current,n);
      setDrawn(true);
    } else setMoved(true);
    paint();
  }
  function loose() {
    hand.current = home;
    last.current = null;
    setMoved(false);
    paint();
  }
  async function beginDrawing() {
    if (pen.current) { silence(); return; }
    loose();
    try {
      const p = writing.byHand();
      pen.current = p;
      setDrawing(true);
      await p.ready;
    } catch {
      silence();
      setMessage("Live touch sound unavailable. You can still set the thread.");
    }
  }
  function erase() {
    draft.current[page] = new Array(SIZE);
    last.current = null;
    setDrawn(false);
    paint();
  }
  function point(event) {
    const box = face.current.getBoundingClientRect();
    steer((event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height);
  }
  function begin(event) {
    if (!loaded || !event.isPrimary || event.button!==0) return;
    face.current.setPointerCapture(event.pointerId);
    begun.current = event.pointerId;
    last.current = null;
    if (run.current) run.current.dragging=true;
    setHolding(true);
    point(event);
  }
  function end(event) {
    if (begun.current!==event.pointerId) return;
    if (run.current) run.current.dragging=false;
    begun.current=null;
    last.current=null;
    setHolding(false);
    paint();
  }
  function keys(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || !loaded) return;
    const { x,y } = hand.current;
    const d = e.shiftKey ? 0.22 : 0.055;
    if (e.key==="ArrowLeft") steer(x-d,y);
    else if (e.key==="ArrowRight") steer(x+d,y);
    else if (e.key==="ArrowUp") steer(x,y-d);
    else if (e.key==="ArrowDown") steer(x,y+d);
    else if (e.key==="Home") loose();
    else if (e.key===" " && !reading) player.toggle();
    else return;
    e.preventDefault();
  }

  function reset(initial = true) {
    player.stop();
    silence();
    draft.current=writing.outline();
    run.current = null;
    if (initial) {
      drawer.current.string = null;
      book.current = originals.current;
      setReturning(false);
      setMessage("");
      choose(0);
    }
    setWave(false);
    show.current = false;
    setShowSource(false);
    loose();
    select(0);
  }

  function put(next, which, text) {
    reset(false);
    book.current=next;
    drawer.current.string=next.map(s => s.changed ? s.ink : null);
    setReturning(true);
    select(which);
    setMessage(text);
    // On a small screen the file picker is below the fold.
    if (face.current.getBoundingClientRect().top < 0) {
      desk.current.scrollIntoView({ block: "start" });
    }
  }

  function takeFilm({ pages, count }) {
    const next = originals.current.slice();
    pages.forEach((ink,i) => { next[i] = fromInk(ink); });
    const last = count < COUNT ? pages.length - 1 : 0;
    put(next, last, count === COUNT ?
      "Five pages read from the film’s music. Draw a part or listen to the new score." :
      "Read "+pages.length+" of 5 pages from the film. Draw into the silence. Listen starts on page I.");
    location.hash = "x";
  }

  function replay() {
    const next = run.current.proofs.map(p=>fromInk(p.ink));
    put(next,0,"These are the five prints the music made. Listen again to pass them on.");
  }
  async function open(e) {
    const take = e.target.files?.[0];
    e.target.value="";
    if (!take || busy || reading) return;
    setReading(true);
    let url;
    try {
      const isWav = /\.wav$/i.test(take.name) || take.type.includes("wav");
      if (take.size>MAX_FILE) throw Error("Use a Study X take or an image up to 19.2 MB.");
      let next = book.current.slice(), which = at.current, text;
      if (isWav) {
        const result = readWave(new Uint8Array(await take.arrayBuffer()));
        next = originals.current.slice();
        result.pages.forEach((p,i) => { next[i]=fromInk(p); });
        const fragment = result.count < COUNT;
        which = fragment ? result.pages.length - 1 : 0;
        text = result.pages.length+" of 5 pages read from stereo. "+
          (fragment ? "Page "+numbers[which]+" holds the end of the take. Unplayed pages keep their original prints. " : "")+
          "Choose Draw a part to answer, then listen and save a new WAV.";
      } else {
        if (!["image/jpeg","image/png","image/webp"].includes(take.type)) throw Error("Choose a JPEG, PNG, WebP or a saved stereo WAV.");
        url = URL.createObjectURL(take);
        const own = await prepare(url);
        next[which] = fromInk(own.ink);
        text = "Your picture is the score for page "+numbers[which]+". A coarse image travels in any WAV you share.";
      }
      if (alive.current) put(next,which,text);
    } catch (err) {
      if (alive.current) setMessage(err.name==="Error" ? err.message : "The file could not be read. Try an original Study X WAV or a smaller picture.");
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (alive.current) setReading(false);
    }
  }

  function savePage() {
    const output = paper();
    const g=output.getContext("2d");
    const heard = run.current?.proofs[page];
    proof.drawPage(g,book.current[page].page,heard?.paper,show.current ? -1 : (heard?.count??0)/SIZE,home,0,true);
    if (!show.current) writing.sketch(output,draft.current[page],heard?.count||0);
    save(output,"The Fifth String "+numbers[page]);
  }

  useEffect(() => {
    if (!wide) return;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const back = button.current;
    face.current.focus({preventScroll:true});
    const inside = (e) => {
      if (e.key==="Escape") { setWide(false); return; }
      if (e.key!=="Tab") return;
      const controls = [...desk.current.querySelectorAll("button:not([disabled]),[tabindex='0']")]
        .filter(n=>n.getClientRects().length);
      if (!controls.length) return;
      if (e.shiftKey && document.activeElement===controls[0]) {
        controls.at(-1).focus(); e.preventDefault();
      } else if (!e.shiftKey && document.activeElement===controls.at(-1)) {
        controls[0].focus(); e.preventDefault();
      }
    };
    document.addEventListener("keydown",inside);
    return () => {
      document.removeEventListener("keydown",inside);
      document.body.style.overflow=previous;
      if (back?.isConnected) back.focus({ preventScroll:true });
    };
  },[wide]);

  const listen = (
    <div className={cut.modes} aria-label="Listen to" role="group">
      {modes.map((name,i)=><button key={name} type="button" aria-pressed={mode===i} onClick={()=>choose(i)}>{name}</button>)}
    </div>
  );
  const change = () => {
    show.current = !show.current;
    setShowSource(show.current);
    paint();
  };
  const full = (
    <button type="button" ref={button} onClick={()=>setWide(!wide)}>
      {wide ? "Close view" : "Enlarge"} <span aria-hidden="true">{wide?"↙":"↗"}</span>
    </button>
  );

  return (
    <>
    {screening && (
      <Screening film={assets.film} receive={takeFilm} ready={loaded && !reading} issue={issue}
        unsaved={returning || locked || wave || draft.current.some(row => row.some(Boolean))} />
    )}
    <section className={styles.work+" "+cut.stage} aria-label="The Fifth String"
      style={screening ? { display: "none" } : undefined}>
      <div className={wide ? cut.cinema : cut.desk} ref={desk}
        role={wide?"dialog":undefined} aria-modal={wide?true:undefined} aria-label={wide?"Full print":undefined}>
        <div className={cut.paper} data-drawing={drawing || undefined}>
          {!loaded && <img alt="" src={assets.prints[0]} />}
          <canvas width="1200" height="1200" tabIndex="0" ref={face}
            aria-label={"Page "+numbers[page]+". "+(book.current?.[page]?.changed ? "An impression made from your score." : descriptions[page])+
              " Use arrows to draw the thread, Home to release it and Space to play or pause."}
            onPointerDown={begin} onPointerMove={e=>{if(begun.current===e.pointerId)point(e);}}
            onLostPointerCapture={end} onPointerCancel={end} onPointerUp={end}
            onKeyDown={keys} className={holding?cut.grip:undefined} />
        </div>
        <div className={cut.lower}>
          {wide && <Listen player={player} disabled={!loaded || reading} compact />}
          <span>{numbers[page]} <i>·</i> {caption || titles[page]}</span>
          {wide && listen}
          <div className={cut.corner}>
            {drawn && !locked && !wave && <button type="button" onClick={erase}>Erase line</button>}
            {moved && <button type="button" onClick={loose}>Release</button>}
            {full}
          </div>
        </div>
        {!wide && (
          <div className={cut.pages} role="group" aria-label="Inspect a print before or after playing">
            {numbers.map((n,i) => <button key={n} type="button" aria-pressed={page===i}
              disabled={locked || !loaded} onClick={()=>select(i)}
              aria-label={"Page "+(i+1)+", "+titles[i]}>
              <span>{n}</span>
            </button>)}
            {loaded && !locked && !wave && (
              <button type="button" className={cut.compare} onClick={beginDrawing} aria-pressed={drawing}>
                {drawing ? "Finish line" : "Draw a part"}
              </button>
            )}
            {loaded && run.current?.proofs[page] &&
              <button type="button" className={cut.compare} onClick={change} aria-pressed={showSource}>
                {showSource ? "See return" : "See original"}
              </button>}
          </div>
        )}
      </div>

      <div className={styles.controls+" "+cut.panel}>
        <StudyName number="X">The Fifth{" "}<br /><em>String</em></StudyName>
        <p className={styles.intro+" "+cut.lede}>Four strings in common. One between your ears. Drag the thread to change what the next print remembers.</p>
        {issue && <p role="alert">The prints could not be opened. <button type="button" onClick={()=>{setIssue(false);setRetry(v=>v+1);}}>Retry prints</button></p>}
        <Transport player={player} name={numbers[page]+" / V"} reset={()=>reset()} disabled={!loaded || reading}>
          <span>{!loaded ? "Opening prints" : returning ? "Return impression" : "First impression"}</span>
        </Transport>
        {!wide && listen}
        <div className={styles.files+" "+cut.archive}>
          <button type="button" disabled={!loaded} onClick={savePage}>Save print ↓</button>
          <SaveTake player={player} title="The Fifth String" buttonText="Save WAV to share ↓"
            onSaved={()=>setMessage("Send the original stereo WAV as a file, not as a voice message or converted audio. The next player can open it here and draw an answer. A coarse version of the print travels with it.")} />
          <button type="button" disabled={!loaded || busy || reading} onClick={()=>file.current.click()}>Open WAV or picture</button>
          {assets.film && <a className={cut.film} href="#x-film">Watch film ↗</a>}
          <input hidden type="file" ref={file} accept=".wav,audio/wav,image/jpeg,image/png,image/webp" aria-label="Open Study X take or picture" onChange={open} />
        </div>
        <p className={cut.handoff}>Play with someone: draw a line, listen for at least a second, then pause and save the WAV. Files stay in this tab unless you share them.</p>
        {wave && <button type="button" className={cut.back} onClick={replay}>Use the five returns as a new score →</button>}
        <div className={cut.message} role="status">{reading ? "Reading locally…" : drawing ?
          "Draw across the paper. Each touch sounds a note. Listen plays your line from left to right." : message}</div>
        <details className={styles.details}>
          <summary>Playing the thread</summary>
          <p>Listen starts at the first page. Trace across the drawing to turn the phrase. Lift it to climb in pitch. Let go and the thread stays there. Choose Release to set it free.</p>
          <p>Before you play, choose <em>Draw a part</em>. Draw across one or more pages. You’ll hear short plucks as you draw. The performance follows the last height you leave at each spot. A live pull takes over until you choose Release.</p>
          <p>Use the arrow keys on the drawing, Shift for a long step, Home to release and Space to play. Escape closes the large view. The numbered pages let you look through the book before or after a take.</p>
          <p>Try <em>Fifth alone</em> on a single speaker. At 1:08, leave the thread free. The other strings fall quiet for a moment. The music plays best in stereo.</p>
          <p>Pause after a second to save a fragment, or let all five pages play. Open the untouched WAV here to read five prints in two inks, each 80 × 80. Every listening position saves the same stereo mix. Converting the file to mono or MP3 can lose the images.</p>
          <p>To play a picture of your own, choose a page and open a JPEG, PNG or WebP. Opening a file clears any lines you drew. Changing the score or starting again replaces an unsaved take. Reset restores the first prints. Files are read in this tab.</p>
        </details>
        <details className={styles.details}>
          <summary>Read the five prints</summary>
          {couplets.map((v,i)=><p key={i} className={cut.couplet}><b>{numbers[i]}</b>{v.map(l=><span key={l}>{l}</span>)}</p>)}
        </details>
      </div>
    </section>
    </>
  );
}
