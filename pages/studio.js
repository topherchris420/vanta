import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Head from "next/head";
import { useRouter } from "next/router";
import practice from "../data/practice";
import SearchEngine from "../lib/research/searchEngine";
import studioContent from "../lib/studio/content";
import terminalModel from "../lib/studio/terminal";
import hallNotes from "../lib/studio/hallNotes";
import quality from "../lib/studio/quality";
import instruments from "../lib/studio/instruments";
import { isMobileDevice, prefersReducedMotion, supportsWebGL } from "../lib/runtimeCapabilities";
import useStudioAudio from "../hooks/useStudioAudio";
import useRecording from "../hooks/useRecording";
import StudioLight from "../components/studio/StudioLight";
import StudioIntro from "../components/studio/StudioIntro";
import { SculptureDrag, StudyDialog } from "../components/studio/panels/Sculpture";
import HandCamera from "../components/studio/HandCamera";
import StudioHud from "../components/studio/StudioHud";
import StudioIndex from "../components/studio/StudioIndex";
import StudioMap from "../components/studio/StudioMap";
import TouchControls from "../components/studio/TouchControls";
import SoundControl from "../components/studio/SoundControl";
import Discoveries from "../components/studio/Discoveries";
import TourCard from "../components/studio/TourCard";
import ObjectPanel from "../components/studio/panels/ObjectPanel";
import Desktop from "../components/studio/Desktop";
import ShareTags from "../components/ShareTags";
import styles from "../styles/Studio.module.css";

// A failed chunk never mounts StudioStage, so its own onFailure cannot run.
function MissingStage({ events }) {
  useEffect(() => { events.onFailure("download"); }, [events]);
  return null;
}

const StudioStage = dynamic(
  () => import("../components/studio/StudioStage").catch(() => MissingStage),
  { ssr: false }
);

function RoomStatus({ ready, entering, fallback, reason, onText, choiceRef }) {
  let message;
  let action;
  if (!ready) {
    message = "Loading studio controls…";
    action = <a href="">Reload the studio</a>;
  } else if (!fallback) {
    message = entering ? "Opening the studio…" : "Preparing the 3D room…";
    action = <button ref={choiceRef} type="button" className={styles.textButton} onClick={onText}>Use text studio</button>;
  } else if (reason === "unsupported") {
    message = "3D is unavailable here. You can use the text studio.";
  } else {
    if (reason === "chosen") message = "Text studio. All instruments are available.";
    else if (reason === "context" || reason === "render") message = "The 3D room stopped. You can continue in the text studio.";
    else message = "The 3D room couldn’t load. You can continue in the text studio.";
    action = <a href="">Reload to try 3D</a>;
  }
  return (
    <div className={styles.introLoading}>
      <span role="status" aria-atomic="true">{message}</span>{" "}{action}
    </div>
  );
}

const { buildStudioContent } = studioContent;
const { createTerminal } = terminalModel;
const { TIERS, initialTier, resolveRequestedTier } = quality;
const { CHLADNI_MODES, SYNTH_DEFAULTS, normalizeSynth, midiToFrequency } = instruments;

const FOUND_KEY = "vanta:studio:found:v1";
const MOBILE_VOICES = hallNotes.voices(practice.channels);
const PRESS_POSITION = [-3.12, 2, 0.54];
const description =
  "A walkable studio built from Christopher Woodyard's portfolio: a library, a workbench, a simulation room, a gallery, and a recording studio, one for each of Vanta's five channels.";

export default function Studio({ documents, notes }) {
  const router = useRouter();
  const content = useMemo(() => buildStudioContent({ practice, documents, notes }), [documents, notes]);
  const { layout } = content;
  const objectsById = useMemo(() => new Map(layout.objects.map((object) => [object.id, object])), [layout]);
  const zonesById = useMemo(() => new Map(layout.zones.map((zone) => [zone.id, zone])), [layout]);
  const engine = useMemo(() => new SearchEngine({ documents }), [documents]);
  const terminal = useMemo(
    () =>
      createTerminal({
        practice,
        documents,
        volumes: content.volumes,
        search: (query) => engine.search(query, { hops: 1 }).results.map((result) => result.document),
        chordName: content.coda.chordName,
      }),
    [documents, content, engine]
  );

  const apiRef = useRef(null);
  const mainRef = useRef(null);
  const indexButtonRef = useRef(null);
  const textChoiceRef = useRef(null);
  const pressEntryWaitingForScene = useRef(false);
  const audio = useStudioAudio();
  const recording = useRecording(content.channelsById.music.artifact);

  const [env, setEnv] = useState({ ready: false, isMobile: false, reducedMotion: false, touch: false });
  const [webgl, setWebgl] = useState("pending");
  const [stageRequested, setStageRequested] = useState(false);
  const [textReason, setTextReason] = useState(null);
  const [apiReady, setApiReady] = useState(false);
  const [tierId, setTierId] = useState(null);
  const [night, setNight] = useState(false);
  // Walking is through Chrisw's eyes; V or the Help menu follows him instead.
  const [avatarView, setAvatarView] = useState(false);
  const [mouseLook, setMouseLook] = useState(null);
  const [lightingHint, setLightingHint] = useState("");
  // Whether the browser can run Ultra (WebGPU with an adapter): null until known.
  const [webgpu, setWebgpu] = useState(null);
  const [tierChoice, setTierChoice] = useState("auto");
  // Whether Obscura is drawing the picture yet, once Ultra is chosen.
  const [ultraOn, setUltraOn] = useState(false);
  // The hand camera (C): out while walking, put away by anything else.
  const [cameraOut, setCameraOut] = useState(false);
  const cameraFocusRef = useRef(null);
  const [avatarReady, setAvatarReady] = useState(false);
  const [phase, setPhase] = useState("intro");
  const [enterRequested, setEnterRequested] = useState(false);
  const [mode, setMode] = useState("walk");
  const [panelId, setPanelId] = useState(null);
  const [sculptures, setSculptures] = useState({});
  const [study, setStudy] = useState(null);
  const [desktop, setDesktop] = useState(null);
  const [transmitting, setTransmitting] = useState(false);
  const [tourIndex, setTourIndex] = useState(null);
  const [zone, setZone] = useState(() => zonesById.get("hall"));
  const [target, setTarget] = useState(null);
  const [overlays, setOverlays] = useState({ map: false, index: false, help: false, found: false });
  const [found, setFound] = useState(() => new Set());
  const [notice, setNotice] = useState("");
  const [cut, setCut] = useState(false);
  const [chord, setChord] = useState(null);
  const chordTimer = useRef(0);
  const [impression, setImpression] = useState(() => ({ ids: content.coda.channelIds, animate: false }));

  const [scope, setScopeState] = useState({ frequency: 440, shape: "sine", amplitude: 0.8, mode: "time", ratio: 1.5, ratioLabel: "3:2", output: false });
  const [plate, setPlateState] = useState({ frequency: CHLADNI_MODES[5].frequency, drive: false });
  const [synth, setSynthState] = useState(SYNTH_DEFAULTS);
  const [held, setHeld] = useState([]);
  const [roomTone, setRoomTone] = useState(false);
  const [lampOn, setLampOn] = useState(false);
  const [patched, setPatched] = useState(false);
  const [controllersUp, setControllersUp] = useState(false);
  const [archiveModel, setArchiveModel] = useState(0);

  const live = webgl === "active";
  const fallback = webgl === "fallback";
  const overlayOpen = Object.values(overlays).some(Boolean);
  const canWalk = phase === "studio" && mode === "walk" && !overlayOpen;
  const api = () => (live ? apiRef.current : null);

  /* ------------------------------------------------------------ runtime */

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)");
    const read = () =>
      setEnv({ ready: true, isMobile: isMobileDevice(), reducedMotion: prefersReducedMotion(), touch: coarse.matches });
    read();
    const supported = supportsWebGL();
    if (!supported) {
      setTextReason("unsupported");
      setWebgl("fallback");
    }
    setTierId(
      resolveRequestedTier(
        window.location.search,
        initialTier({
          isMobile: isMobileDevice(),
          reducedMotion: motion.matches,
          deviceMemory: navigator.deviceMemory,
          hardwareConcurrency: navigator.hardwareConcurrency,
        }),
        false
      )
    );
    // Ultra needs WebGPU. Ask for an adapter once; the Graphics menu offers
    // Ultra only if one is given.
    if (navigator.gpu?.requestAdapter) {
      navigator.gpu.requestAdapter({ powerPreference: "high-performance" })
        .then((adapter) => setWebgpu(Boolean(adapter)), () => setWebgpu(false));
    } else setWebgpu(false);
    try {
      const stored = JSON.parse(window.localStorage.getItem(FOUND_KEY) || "[]");
      const known = new Set(layout.discoveries.map((entry) => entry.id));
      if (Array.isArray(stored)) setFound(new Set(stored.filter((id) => known.has(id))));
    } catch {
      // A fresh visit, then.
    }
    motion.addEventListener("change", read);
    coarse.addEventListener("change", read);
    return () => {
      motion.removeEventListener("change", read);
      coarse.removeEventListener("change", read);
    };
  }, [layout]);

  const announce = useCallback((text) => setNotice(text), []);

  // Scene construction and shader compilation can occupy the main thread.
  // Give the intro a short head start. A request for the room skips the
  // grace period, but still gives the status a paint before construction.
  // Only the stage's onReady can mark the scene active.
  const wantsRoom = enterRequested || night || mode === "tour";
  useEffect(() => {
    if (!env.ready || stageRequested || fallback) return;
    let frame;
    const start = () => setStageRequested(true);
    if (wantsRoom) {
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(start); });
      return () => cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(start, 2000);
    return () => window.clearTimeout(timer);
  }, [env.ready, stageRequested, fallback, wantsRoom]);

  const flashCut = useCallback(() => {
    if (!env.reducedMotion) return;
    setCut(true);
    window.setTimeout(() => setCut(false), 240);
  }, [env.reducedMotion]);

  const discover = useCallback(
    (id) => {
      setFound((previous) => {
        if (previous.has(id)) return previous;
        const next = new Set(previous).add(id);
        try {
          window.localStorage.setItem(FOUND_KEY, JSON.stringify([...next]));
        } catch {
          // Storage is a convenience.
        }
        const entry = layout.discoveries.find((item) => item.id === id);
        if (entry) announce(`Found: ${entry.title}. ${next.size} of ${layout.discoveries.length}.`);
        return next;
      });
    },
    [layout, announce]
  );

  /* -------------------------------------------------------------- chords */

  const threadChord = useCallback(
    (id) => {
      const thread = content.threads.find((entry) => entry.id === id);
      return { id: `thread-${id}`, name: thread.name, channelIds: thread.channelIds, frequencies: thread.frequencies };
    },
    [content]
  );
  const codaChord = useMemo(
    () => ({ id: "coda", name: content.coda.name, channelIds: content.coda.channelIds, frequencies: content.coda.frequencies }),
    [content]
  );

  const printChord = useCallback((ids) => {
    if (ids.length === practice.channels.length) return codaChord;
    const voices = practice.channels.filter(channel => ids.includes(channel.id)).sort((a, b) => a.frequency - b.frequency);
    return {
      id: "press", name: voices.map(channel => channel.note).join(" · "),
      channelIds: ids, frequencies: voices.map(channel => channel.frequency),
    };
  }, [codaChord]);

  // A chord lights its rooms and, with sound on, sounds once. A held chord
  // stays lit until released; an unheld one lets go after a few seconds.
  const sound = useCallback(
    (next, { hold = false, position } = {}) => {
      window.clearTimeout(chordTimer.current);
      setChord(next);
      if (!recording.playing) audio.strum(next.frequencies, { position });
      if (!hold) {
        chordTimer.current = window.setTimeout(
          () => setChord((current) => (current && current.id === next.id ? null : current)),
          5200
        );
      }
    },
    [audio, recording.playing]
  );
  useEffect(() => () => window.clearTimeout(chordTimer.current), []);

  /* --------------------------------------------- state into the scene */

  useEffect(() => {
    api()?.setNight(night);
  }, [night, apiReady, live]);
  useEffect(() => {
    api()?.setChord(chord ? chord.channelIds : null);
  }, [chord, apiReady, live]);
  useEffect(() => {
    api()?.setPrint(impression.ids, impression.animate);
  }, [impression, apiReady, live]);
  useEffect(() => {
    api()?.setScope(scope);
    audio.setGenerator({ on: scope.output && audio.soundEnabled && !recording.playing && !transmitting, ...scope });
  }, [scope, apiReady, live, audio.soundEnabled, recording.playing, transmitting]);
  useEffect(() => {
    api()?.setPlate({ ...plate, energy: 1 });
    audio.setDrive({ on: plate.drive && audio.soundEnabled && !recording.playing && !transmitting, frequency: plate.frequency });
  }, [plate, apiReady, live, audio.soundEnabled, recording.playing, transmitting]);
  useEffect(() => {
    api()?.setSynth({ params: synth, held });
  }, [synth, held, apiReady, live]);
  useEffect(() => {
    api()?.setRecord({ playing: recording.playing, time: recording.time });
    if (recording.playing) {
      discover("record");
      audio.releaseStrums();
      audio.spatializeRecording(recording.audioRef.current, [-3.08, 0.95, 6.47]);
    }
  }, [recording.playing, recording.time, apiReady, live]);
  useEffect(() => {
    api()?.setLamp(lampOn);
  }, [lampOn, apiReady, live]);
  useEffect(() => {
    api()?.setPatched(patched);
  }, [patched, apiReady, live]);
  useEffect(() => {
    api()?.setControllers(controllersUp);
  }, [controllersUp, apiReady, live]);
  useEffect(() => {
    if (apiReady) api()?.setArchiveModel(archiveModel);
  }, [archiveModel, apiReady, live]);
  useEffect(() => {
    api()?.setReducedMotion(env.reducedMotion);
  }, [env.reducedMotion, apiReady, live]);
  useEffect(() => {
    api()?.setCovered(Boolean(desktop || study) || overlays.map);
  }, [desktop, study, overlays.map, apiReady, live]);

  // An open panel takes the right of the screen, or the bottom on a phone;
  // the camera centres the object in what is left.
  useEffect(() => {
    const scene = api();
    if (!scene) return undefined;
    const apply = () => {
      if (!panelId && tourIndex === null) {
        scene.setInset({ right: 0, bottom: 0 });
        return;
      }
      const wide = window.innerWidth > 760;
      if (panelId) {
        scene.setInset(wide ? { right: Math.min(460, window.innerWidth * 0.45), bottom: 0 } : { right: 0, bottom: window.innerHeight * 0.5 });
      } else {
        scene.setInset(wide ? { right: 0, bottom: 0 } : { right: 0, bottom: window.innerHeight * 0.3 });
      }
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [panelId, tourIndex, apiReady, live]);

  useEffect(() => {
    const sync = () => audio.setRoomTone({
      on: !study && roomTone && audio.soundEnabled && !recording.playing && !transmitting && !document.hidden,
      spatial: live,
    });
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [study, roomTone, audio, recording.playing, live, transmitting]);

  // The listener follows the visitor, so placed sounds stay where they are.
  useEffect(() => {
    if (!audio.soundEnabled || !live) return undefined;
    const timer = window.setInterval(() => {
      const pose = apiRef.current?.getPose();
      if (pose) audio.setListener(pose);
    }, 100);
    return () => window.clearInterval(timer);
  }, [audio.soundEnabled, live, audio]);

  /* ----------------------------------------------------------- moving */

  const openComputer = useCallback(async () => {
    setPanelId(null);
    setTourIndex(null);
    setOverlays((current) => ({ ...current, index: false }));
    announce("At the computer.");
    const scene = api();
    if (scene) {
      setMode("moving");
      flashCut();
      await scene.focus("computer");
      setDesktop({ rect: scene.getScreenRect("computer") });
    } else {
      setDesktop({ rect: null });
    }
    setMode("desktop");
  }, [live, announce, flashCut]);

  const openObject = useCallback(
    (id) => {
      const object = objectsById.get(id);
      if (!object) return;
      if (object.kind === "computer") {
        openComputer();
        return;
      }
      setTourIndex(null);
      setOverlays((current) => ({ ...current, index: false, help: false, found: false }));
      setPanelId(id);
      setMode("panel");
      const scene = api();
      if (scene) {
        flashCut();
        scene.focus(id);
      }
    },
    [objectsById, openComputer, live, flashCut]
  );

  const releaseInstrument = useCallback((object) => {
    if (!object) return;
    if (object.kind === "keyboard") {
      audio.allNotesOff();
      setHeld([]);
    }
    if (object.kind === "scope") setScopeState((current) => ({ ...current, output: false }));
    if (object.kind === "chladni") setPlateState((current) => ({ ...current, drive: false }));
    if (object.kind === "coda") {
      audio.releaseStrums();
      setChord((current) => (current && (current.id === "coda" || current.id === "press" || current.id.startsWith("thread-")) ? null : current));
    }
  }, [audio]);

  const closePanel = useCallback(() => {
    releaseInstrument(objectsById.get(panelId));
    setPanelId(null);
    setMode("walk");
    if (pressEntryWaitingForScene.current && webgl === "pending") {
      pressEntryWaitingForScene.current = false;
      setPhase("intro");
      return;
    }
    const scene = api();
    if (scene) {
      flashCut();
      scene.release();
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [panelId, objectsById, releaseInstrument, live, flashCut, webgl]);

  const leaveComputer = useCallback(() => {
    setDesktop(null);
    setMode("walk");
    api()?.release();
    announce("Back in the studio.");
    mainRef.current?.focus({ preventScroll: true });
  }, [live, announce]);

  const find = useCallback(
    (objectId) => {
      if (desktop) setDesktop(null);
      if (panelId) releaseInstrument(objectsById.get(panelId));
      openObject(objectId);
    },
    [desktop, panelId, objectsById, releaseInstrument, openObject]
  );

  const goto = useCallback(
    (roomId) => {
      if (desktop) setDesktop(null);
      if (panelId) releaseInstrument(objectsById.get(panelId));
      setPanelId(null);
      setTourIndex(null);
      const seated = roomId === "window-seat";
      setMode(seated ? "seated" : "walk");
      setOverlays((current) => ({ ...current, map: false }));
      mainRef.current?.focus({ preventScroll: true });
      const room = zonesById.get(roomId);
      announce(seated ? "Window seat. Press Escape to stand up." : `Walking to ${room?.name ?? roomId}.`);
      const scene = api();
      if (scene) {
        flashCut();
        if (seated) scene.focus("north-window", { seated: true });
        else scene.goto(roomId);
      }
    },
    [desktop, panelId, objectsById, zonesById, releaseInstrument, announce, live, flashCut]
  );

  const enter = useCallback(() => setEnterRequested(true), []);

  const chooseTextStudio = () => {
    pressEntryWaitingForScene.current = false;
    setTextReason("chosen");
    setWebgl("fallback");
    if (phase === "intro") enter();
    else document.getElementById(panelId ? "object-panel-title" : "tour-title")?.focus({ preventScroll: true });
  };

  // Open the instrument even if the 3D scene is still loading or unavailable.
  const startChordPress = useCallback(() => {
    setEnterRequested(false);
    setPhase("studio");
    const scene = api();
    pressEntryWaitingForScene.current = !scene && webgl === "pending";
    scene?.enter();
    openObject("coda");
  }, [live, webgl, openObject]);

  // Enter is a visitor choice, not a renderer-readiness signal: a slow 3D
  // chunk must not strand the camera in its opening shot.
  useEffect(() => {
    if (!enterRequested || phase !== "intro" || webgl === "pending") return;
    setPhase("studio");
    setMode("walk");
    const scene = api();
    if (scene) {
      flashCut();
      scene.enter();
      announce("In the Hall. The workstation is ahead, the Event Horizon Archive beyond it.");
      mainRef.current?.focus({ preventScroll: true });
    } else {
      setOverlays((current) => ({ ...current, index: true }));
      document.getElementById("studio-index")?.focus();
    }
  }, [enterRequested, phase, webgl, live, announce, flashCut]);

  const startTour = useCallback(() => {
    setEnterRequested(false);
    setPhase("studio");
    setMode("tour");
    setTourIndex(0);
  }, []);

  const endTour = useCallback(() => {
    setTourIndex(null);
    setMode("walk");
    if (webgl === "pending") {
      setPhase("intro");
      setEnterRequested(true);
    } else {
      api()?.stand();
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [live, webgl]);

  useEffect(() => {
    if (tourIndex === null) return;
    const stop = content.tour[tourIndex];
    const scene = api();
    if (scene) {
      flashCut();
      if (stop.object) scene.focus(stop.object);
      else scene.view(stop.view);
    }
    if (stop.object === "coda") {
      setImpression({ ids: codaChord.channelIds, animate: true });
      scene?.strikeChimes(codaChord.channelIds);
      sound(codaChord, { position: PRESS_POSITION });
    }
  }, [tourIndex, apiReady, live]);

  /* -------------------------------------------------------- the things */

  const anchorOf = (id) => objectsById.get(id)?.anchor;

  const synthRef = useRef(synth);
  synthRef.current = synth;
  const controllersRef = useRef(controllersUp);
  controllersRef.current = controllersUp;

  const audioRef = useRef(audio);
  audioRef.current = audio;
  const playingRef = useRef(recording.playing);
  playingRef.current = recording.playing;

  const noteOn = useCallback(
    (midi) => {
      setHeld((current) => (current.includes(midi) ? current : [...current, midi]));
      if (!playingRef.current) audioRef.current.noteOn(midi, synthRef.current);
      if (controllersRef.current && midi === 60) discover("third-note");
    },
    [discover]
  );
  const noteOff = useCallback((midi) => {
    setHeld((current) => current.filter((value) => value !== midi));
    audioRef.current.noteOff(midi);
  }, []);

  const samplePlate = useCallback(({ frequency, energy }) => {
    api()?.setPlate({ frequency: frequency ?? plate.frequency, drive: frequency !== null, energy });
  }, [live, plate.frequency]);

  const instrumentsState = {
    scope,
    setScope: (next) => setScopeState((current) => ({ ...current, ...next })),
    plate,
    setPlate: (next) => setPlateState((current) => ({ ...current, ...next })),
    scatterPlate: () => api()?.scatterPlate(),
    samplePlate,
    synth,
    setSynth: (next) => setSynthState((current) => normalizeSynth({ ...current, ...next })),
    held,
    noteOn,
    noteOff,
    recording,
  };

  const pullPrint = (ids, preset) => {
    const next = preset || printChord(ids);
    audio.releaseStrums();
    setImpression({ ids, animate: true });
    api()?.strikeChimes(ids);
    if (ids.length === practice.channels.length) discover("coda");
    sound(next, { position: PRESS_POSITION, hold: Boolean(preset) });
  };
  const actions = {
    close: closePanel,
    adjustSculpture: (id, next) => {
      setSculptures(current => ({ ...current, [id]: next }));
      api()?.setSculpture(id, next);
    },
    playStudy: selected => {
      recording.pause();
      setStudy(selected);
    },
    open: openObject,
    find,
    goto,
    setRoomTone,
    toggleLamp: () => {
      const next = !lampOn;
      setLampOn(next);
      if (next) {
        discover("lamp");
        discover("provenance");
        sound(threadChord("provenance"), { position: anchorOf("lamp") });
      }
    },
    strikeFork: () => {
      api()?.strikeFork();
      discover("resonance");
      sound(threadChord("resonance"), { position: anchorOf("fork") });
    },
    toggleControllers: () => {
      const next = !controllersUp;
      setControllersUp(next);
      if (next) {
        discover("agency");
        sound(threadChord("agency"), { position: anchorOf("seats") });
      }
    },
    holdThird: (start) => {
      const agency = content.threads.find((thread) => thread.id === "agency");
      if (start) {
        discover("third-note");
        sound(
          {
            id: "third",
            name: "With the third",
            channelIds: [...new Set(["writing", ...agency.channelIds])],
            frequencies: [midiToFrequency(60), ...agency.frequencies],
          },
          { hold: true, position: anchorOf("seats") }
        );
      } else {
        setChord((current) => (current?.id === "third" ? null : current));
      }
    },
    togglePatch: () => {
      const next = !patched;
      setPatched(next);
      if (next) {
        discover("translation");
        sound(threadChord("translation"), { position: anchorOf("patch") });
      }
    },
    togglePrintNote: (id) => {
      const ids = impression.ids.includes(id) ? impression.ids.filter(note => note !== id) : [...impression.ids, id];
      if (ids.length) pullPrint(ids);
    },
    pullPrint: () => pullPrint(impression.ids),
    // A reopened edition is pressed like any other choice: the pen redraws it,
    // and it sounds only if sound is already on.
    reopenEdition: (ids) => pullPrint(ids),
    tuneThread: (id) => {
      const next = threadChord(id);
      if (chord?.id === next.id) {
        audio.releaseStrums();
        setChord(null);
        return;
      }
      pullPrint(next.channelIds, next);
    },
    setArchiveModel: (index) => {
      setArchiveModel(index);
      discover("write-event");
    },
    nextArchiveModel: () => {
      setArchiveModel((current) => (current + 1) % 4);
      discover("write-event");
    },
    crossIntoAtlas: (event) => {
      event.preventDefault();
      api()?.archivePulse();
      window.setTimeout(() => router.push("/research"), env.reducedMotion ? 150 : 800);
    },
    resolved: () => {
      discover("resolved");
      sound(codaChord);
    },
  };

  const desktopActions = useMemo(
    () => ({ goto, find, soundChord: () => { discover("coda"); sound(codaChord); }, resolved: actions.resolved }),
    // actions.resolved reads only stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goto, find, discover, sound, codaChord]
  );

  /* ------------------------------------------------------------- input */

  useEffect(() => {
    if (mouseLook !== "denied") return;
    const timer = window.setTimeout(() => setMouseLook(null), 3600);
    return () => window.clearTimeout(timer);
  }, [mouseLook]);

  useEffect(() => {
    if (!lightingHint) return;
    const timer = window.setTimeout(() => setLightingHint(""), 1600);
    return () => window.clearTimeout(timer);
  }, [lightingHint]);

  const onSoundToggle = useCallback(async () => {
    const on = await audio.toggleSound();
    if (on) {
      announce("Sound on.");
      if (panelId === "coda") {
        if (!recording.playing) audio.strum(printChord(impression.ids).frequencies, { position: PRESS_POSITION });
      } else if (zone?.kind === "channel") {
        audio.bell(zone.frequency, [zone.pendant.x, zone.pendant.y, zone.pendant.z]);
      } else {
        audio.strum(content.coda.frequencies);
      }
    } else {
      announce("Sound off.");
      setRoomTone(false);
      setScopeState((current) => ({ ...current, output: false }));
    }
  }, [audio, zone, content, announce, panelId, impression, printChord, recording.playing]);

  const mobileAvailable = live && canWalk && zone?.id === "hall";
  const playMobile = useCallback((id) => {
    const voice = MOBILE_VOICES.find(item => item.id === id);
    const scene = apiRef.current;
    // A key can arrive between a room change and React replacing the
    // previous listener. Only the live position can authorize a strike.
    if (!mobileAvailable || !voice || scene?.getPose().zone !== "hall" || scene.mode !== "walk") return;
    const name = voice.note + " · " + zonesById.get(id).name;
    audio.releaseStrums();
    scene.strikeChimes([id]);
    sound({ id: "mobile", name, channelIds: [id], frequencies: [voice.frequency] },
      { position: scene.mobilePosition(id) });
    announce(name + ". " + voice.frequency + " Hz.");
  }, [mobileAvailable, zonesById, audio, sound, announce]);

  const selectOverlay = useCallback((name, open) => {
    setOverlays((current) => {
      const next = { map: false, index: false, help: false, found: false };
      next[name] = open ?? !current[name];
      return next;
    });
  }, []);

  const changeView = useCallback((enabled) => {
    setAvatarView(enabled);
    apiRef.current?.setAvatarView(enabled);
    announce(enabled ? "Over Chrisw’s shoulder." : "Through Chrisw’s eyes.");
  }, [announce]);

  useEffect(() => {
    if (!canWalk || !live) setCameraOut(false);
  }, [canWalk, live]);
  const putCameraAway = useCallback(() => {
    setCameraOut(false);
    mainRef.current?.focus({ preventScroll: true });
  }, []);

  const closeIndex = useCallback(() => {
    selectOverlay("index", false);
    (indexButtonRef.current ?? mainRef.current)?.focus({ preventScroll: true });
  }, [selectOverlay]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (desktop || study || event.metaKey || event.ctrlKey || event.altKey) return;
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (overlays.map || event.defaultPrevented) return;
      if (event.key === "Escape") {
        if (enterRequested && phase === "intro") {
          setEnterRequested(false);
        } else if (cameraOut) {
          putCameraAway();
        } else if (overlays.help || overlays.found) {
          setOverlays((current) => ({ ...current, help: false, found: false }));
        } else if (panelId || mode === "seated") {
          closePanel();
        } else if (tourIndex !== null) {
          endTour();
        } else if (overlays.index && !fallback) {
          closeIndex();
        }
        return;
      }
      if (typing || !canWalk) return;
      if (live && event.key.toLowerCase() === "g") {
        if (!event.repeat && apiRef.current) {
          const enabled = !apiRef.current.getLighting().indirect;
          apiRef.current.setIndirect(enabled);
          setLightingHint(enabled ? "Global illumination" : "Direct only");
        }
        return;
      }
      if (live && event.key.toLowerCase() === "c") {
        if (!event.repeat) {
          if (cameraOut) putCameraAway();
          else setCameraOut(true);
        }
        return;
      }
      if (cameraOut) return;
      if (live && event.key.toLowerCase() === "v") {
        if (!event.repeat) changeView(!avatarView);
        return;
      }
      if (mobileAvailable && /^[1-5]$/.test(event.key)) {
        if (!event.repeat) playMobile(MOBILE_VOICES[Number(event.key) - 1].id);
        return;
      }
      const onButton = event.target instanceof HTMLElement && /^(BUTTON|A)$/.test(event.target.tagName);
      if ((event.key === "e" || event.key === "E" || (event.key === "Enter" && !onButton)) && target) {
        event.preventDefault();
        openObject(target.id);
      } else if ((event.key === "m" || event.key === "M") && live && !event.repeat) {
        selectOverlay("map", true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [desktop, study, overlays, panelId, tourIndex, mode, canWalk, target, live, fallback, closePanel, closeIndex, endTour, openObject, selectOverlay, mobileAvailable, playMobile, changeView, avatarView, cameraOut, putCameraAway, enterRequested, phase]);

  // The pending action disappears on either outcome. Leave focus on an
  // instrument key (or any other control) alone if the visitor moved on.
  const retireTextChoice = () => {
    if (document.activeElement !== textChoiceRef.current) return;
    const target = panelId ? "object-panel-title" : tourIndex !== null ? "tour-title" : "studio-enter";
    document.getElementById(target)?.focus({ preventScroll: true });
  };
  const stageEvents = {
    onAvatarReady: () => setAvatarReady(true),
    onReady: (scene) => {
      retireTextChoice();
      scene.setAvatarView(avatarView);
      if (pressEntryWaitingForScene.current) {
        pressEntryWaitingForScene.current = false;
        scene.enter();
        if (panelId === "coda") scene.focus("coda");
      }
      setWebgl("active");
      setApiReady(true);
      // Browser checks drive the camera through this; visitors never need it.
      if (/[?&]inspect\b/.test(window.location.search)) window.__vantaStudio = scene;
    },
    onFailure: (reason) => {
      retireTextChoice();
      setTextReason(reason);
      setAvatarReady(false);
      pressEntryWaitingForScene.current = false;
      setOverlays(current => ({ ...current, map: false }));
      setMode(current => current === "seated" ? "walk" : current);
      setWebgl("fallback");
      setApiReady(false);
      if (panelId && panelId !== "coda") announce("The 3D studio is unavailable. Continue in the text studio.");
    },
    onZone: (next) => {
      setZone(next);
      if (phase !== "studio" || desktop) return;
      if (next.kind === "channel") {
        announce(`${next.name}. ${next.lede}`);
        if (audio.soundEnabled && !recording.playing && !chord) {
          audio.bell(next.frequency, [next.pendant.x, next.pendant.y, next.pendant.z]);
        }
      } else {
        announce(next.name + ".");
      }
    },
    onTarget: setTarget,
    onMouseLook: (state) => {
      setMouseLook(state);
      if (state === "locked") {
        mainRef.current?.focus({ preventScroll: true });
        announce("Mouse look on. Press Escape to release the pointer.");
      }
    },
    onMobileNote: playMobile,
    onPick: (object) => {
      if (phase !== "studio" || !object || desktop || overlayOpen) return;
      if (mode === "walk" || mode === "panel" || mode === "tour") openObject(object.id);
    },
    onUltra: (active) => {
      setUltraOn(active);
      if (active) announce("Ultra lighting is on.");
    },
    onTierChange: (next, reason) => {
      setTierId(next);
      if (reason === "auto") announce(`Graphics lowered to ${TIERS[next].label} to keep the studio smooth.`);
      if (reason === "engine") {
        setTierChoice((choice) => (choice === "ultra" ? next : choice));
        announce(`Ultra could not run here, so the studio is drawn on ${TIERS[next].label}.`);
      }
    },
  };

  const onTier = (choice) => {
    setTierChoice(choice);
    const scene = api();
    if (choice === "auto") scene?.setAutoQuality(true);
    else {
      scene?.setTier(choice);
      setTierId(choice);
    }
  };

  // `?tier=ultra` waits for the scene and the adapter, then chooses Ultra as
  // the visitor would.
  const requestedTier = useRef(false);
  useEffect(() => {
    if (!apiReady || !webgpu || requestedTier.current) return;
    requestedTier.current = true;
    if (resolveRequestedTier(window.location.search, "high", true) === "ultra") onTier("ultra");
    // onTier only reaches the scene and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, webgpu]);

  const panelObject = panelId ? objectsById.get(panelId) : null;
  const panelZone = panelObject ? zonesById.get(panelObject.room) : null;
  const entering = enterRequested && phase === "intro" && webgl === "pending";
  const roomStatus = !live && (
    <RoomStatus ready={env.ready} entering={entering} fallback={fallback} reason={textReason}
      onText={chooseTextStudio} choiceRef={textChoiceRef} />
  );
  const panelState = {
    sculpture: sculptures[panelId] ?? { turn: 0, amount: .32, form: "ix" },
    printIds: impression.ids,
    showPaper: !live,
    roomStatus,
    fallback,
    soundEnabled: audio.soundEnabled,
    roomTone,
    lampOn,
    patched,
    controllersUp,
    chord,
    archiveModel,
    discoveries: found,
  };

  const lightControl = !fallback && <StudioLight night={night} onChange={setNight} />;
  const soundControl = (
    <SoundControl soundEnabled={audio.soundEnabled} soundAvailable={audio.soundAvailable} onToggle={onSoundToggle} />
  );

  return (
    <div
      className={styles.studio}
      data-studio-root=""
      data-phase={phase}
      data-night={night}
      data-mode={mode}
      data-webgl={webgl}
      data-mouse-look={canWalk && live ? mouseLook : null}
      data-panel={panelObject ? "true" : "false"}
    >
      <Head>
        <title>Deus sive Natura — Christopher Woodyard · Vanta</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <ShareTags path="/studio" title="Deus sive Natura — Christopher Woodyard · Vanta" description={description} />

      <a href="#studio-index" className={styles.skipLink}>
        Skip to the studio index
      </a>

      {stageRequested && tierId && !fallback && (
        <StudioStage
          apiRef={apiRef}
          layout={layout}
          practice={practice}
          documents={documents}
          tierId={tierId}
          reducedMotion={env.reducedMotion}
          isMobile={env.isMobile}
          controlsEnabled={canWalk}
          focusRef={cameraFocusRef}
          events={stageEvents}
          className={styles.stage}
        />
      )}
      <div className={styles.vignette} aria-hidden="true" />
      {lightingHint && canWalk && live && (
        <p className={styles.mouseHint} role="status">{lightingHint}</p>
      )}
      {!lightingHint && mouseLook === "denied" && canWalk && live && (
        <p className={styles.mouseHint} role="status">Mouse look unavailable. Drag to look around.</p>
      )}

      <main
        id="studio-main"
        ref={mainRef}
        tabIndex={-1}
        className={styles.main}
        // The desktop is modal: nothing behind it can take focus.
        inert={desktop ? "" : undefined}
        aria-hidden={desktop ? "true" : undefined}
      >
        {panelObject?.kind === "sculpture" && live && !overlayOpen && (
          <SculptureDrag key={panelId} object={panelObject} current={panelState.sculpture} adjust={actions.adjustSculpture} />
        )}
        {phase === "intro" && (
          <StudioIntro
            onPortrait={live && avatarReady ? on => apiRef.current?.setPortrait(on) : null}
            onEnter={enter}
            onTour={startTour}
            onChordPress={startChordPress}
            ready={env.ready}
            roomStatus={roomStatus}
            lightControl={lightControl}
            soundControl={soundControl}
            webgl={webgl}
            ultra={webgpu && live && !env.isMobile ? (ultraOn ? "on" : tierId === "ultra" ? "starting" : "off") : null}
            onUltra={() => onTier("ultra")}
            entering={entering}
          />
        )}

        {phase === "studio" && mode === "seated" && live && (
          <div className={styles.windowSeat} role="group" aria-label="Window seat">
            {lightControl}
            {soundControl}
            <button autoFocus type="button" onClick={closePanel} className={styles.hudButton} aria-keyshortcuts="Escape">
              Stand up
            </button>
          </div>
        )}

        {cameraOut && canWalk && live && (
          <HandCamera
            apiRef={apiRef}
            ultra={ultraOn}
            focusRef={cameraFocusRef}
            onSaved={(saved) => setLightingHint(saved ? "Photograph saved" : "The photograph could not be saved. Try again.")}
            onClose={putCameraAway}
          />
        )}

        {phase === "studio" && !(cameraOut && canWalk && live) && (mode !== "seated" || !live) && (
          <StudioHud
            zone={zone}
            chord={chord}
            target={target}
            mobileVoices={mobileAvailable ? MOBILE_VOICES : null}
            onMobileNote={playMobile}
            interactLabel={target?.verb}
            onInteract={() => target && openObject(target.id)}
            lightControl={lightControl}
            soundControl={soundControl}
            discoveries={found}
            totalDiscoveries={layout.discoveries.length}
            panels={overlays}
            onToggle={selectOverlay}
            indexButtonRef={indexButtonRef}
            tierChoice={tierChoice}
            onTier={onTier}
            webgpu={webgpu}
            avatarView={avatarView}
            onAvatarView={changeView}
            touch={env.touch}
            showPrompt={canWalk && live}
            mouseLook={mouseLook === "locked"}
            canMap={live}
            onCamera={() => setCameraOut(true)}
            apiRef={apiRef}
          />
        )}

        {study && <StudyDialog study={study} close={() => setStudy(null)} />}

        <StudioIndex
          content={content}
          practice={practice}
          onOpen={id => id === "coda" && phase === "intro" ? startChordPress() : openObject(id)}
          roomStatus={fallback && phase === "studio" && !panelId && tourIndex === null ? roomStatus : null}
          open={overlays.index}
          fallback={fallback && phase === "studio"}
          onActivate={() => selectOverlay("index", true)}
          onClose={closeIndex}
        />

        {panelObject && (
          <ObjectPanel
            object={panelObject}
            zone={panelZone}
            practice={practice}
            content={content}
            state={panelState}
            actions={actions}
            instruments={instrumentsState}
          />
        )}

        {tourIndex !== null && (
          <TourCard
            roomStatus={roomStatus}
            stop={content.tour[tourIndex]}
            index={tourIndex}
            count={content.tour.length}
            onPrevious={() => setTourIndex((current) => Math.max(current - 1, 0))}
            onNext={() => setTourIndex((current) => Math.min(current + 1, content.tour.length - 1))}
            onEnd={endTour}
          />
        )}

        {phase === "studio" && overlays.map && live && (
          <StudioMap
            layout={layout}
            apiRef={apiRef}
            zoneId={zone?.id}
            chordIds={chord?.channelIds}
            onGo={goto}
            onClose={() => selectOverlay("map", false)}
          />
        )}

        {overlays.found && (
          <Discoveries
            list={layout.discoveries}
            found={found}
            onClose={() => setOverlays((current) => ({ ...current, found: false }))}
          />
        )}

        {env.touch && canWalk && live && <TouchControls apiRef={apiRef} />}

        <div className={styles.visuallyHidden} aria-live="polite" aria-atomic="true">
          {notice}
        </div>
      </main>

      {desktop && (
        <Desktop
          originRect={desktop.rect}
          onLeave={leaveComputer}
          content={content}
          practice={practice}
          terminal={terminal}
          transmitting={transmitting}
          setTransmitting={setTransmitting}
          recording={recording}
          audio={audio}
          reducedMotion={env.reducedMotion}
          compact={env.isMobile}
          actions={desktopActions}
        />
      )}

      {recording.element}
      {cut && <div className={styles.cut} aria-hidden="true" />}
    </div>
  );
}

export async function getStaticProps() {
  const fs = require("node:fs");
  const path = require("node:path");
  const catalog = require("../data/research/curatedKnowledge.json");
  const mathResearch = fs.readFileSync(path.join(process.cwd(), "docs", "MATH_RESEARCH.md"), "utf8");
  return { props: { documents: catalog.documents, notes: { mathResearch } } };
}
