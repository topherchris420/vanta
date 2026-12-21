import { useCallback, useEffect, useRef, useState } from "react";
import reels from "../../lib/autopoiesis/reels";
const { RATE, unpack, wav } = reels;

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function clock(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export const label = {
  idle: "Listen", loading: "Cancel", running: "Pause", paused: "Resume",
  done: "Play again", error: "Retry sound",
};

// Each study owns one context. Loading and resume can settle in either order.
// Invalidate the old play request on every stop, tab hide or change of study.
export function usePlayer({ sources, make, count, seconds, onFrame, onEnd, monitor }) {
  const engine = useRef(null);
  const take = useRef([]);
  const elapsed = useRef(0);
  const [state, setState] = useState("idle");
  const [time, setTime] = useState(0);
  const release = useCallback(() => {
    const s = engine.current;
    engine.current = null;
    if (!s) return;
    s.abort.abort();
    cancelAnimationFrame(s.animation);
    clearInterval(s.timer);
    s.context.close().catch(() => {});
  }, []);
  const stop = useCallback(() => {
    release();
    elapsed.current = 0;
    take.current = [];
    setTime(0);
    setState("idle");
  }, [release]);

  const fail = useCallback((s) => {
    if (engine.current !== s) return;
    release();
    setState("error");
  }, [release]);

  const pause = useCallback(() => {
    const s = engine.current;
    if (!s) return;
    if (s.loading) return stop();
    s.playing = false;
    cancelAnimationFrame(s.animation);
    clearInterval(s.timer);
    if (s.origin != null) elapsed.current = Math.max(0, s.context.currentTime - s.origin);
    s.context.suspend().catch(() => fail(s));
    setState("paused");
  }, [fail, stop]);

  useEffect(() => {
    function hide() {
      if (document.hidden) pause();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    window.addEventListener("beforeprint", pause);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("beforeprint", pause);
      release();
    };
  }, [pause, release, stop]);

  const total = count * seconds;
  async function toggle() {
    let s = engine.current;
    if (s?.playing || s?.loading) return pause();
    try {
      if (!s) {
        stop();
        const Context = window.AudioContext || window.webkitAudioContext;
        const context = new Context();
        s = { context, abort: new AbortController(), next: 0, shown: -1, loading: true, origin: null };
        engine.current = s;
        setState("loading");
        const [, ...reels] = await Promise.all([
          context.resume(),
          ...Object.entries(sources).map(async ([name, src]) => {
            const response = await fetch(src, { signal: s.abort.signal });
            if (!response.ok) throw new Error("Reel unavailable");
            return unpack(new Uint8Array(await response.arrayBuffer()), name);
          }),
        ]);
        if (engine.current !== s) return;
        s.render = make(reels.flat());
        s.monitor = monitor?.(context);
      } else {
        s.loading = true;
        setState("loading");
        await s.context.resume();
      }
      if (engine.current !== s) return;
      if (document.hidden) return stop();
      s.loading = false;
      s.playing = true;
      const active = () => engine.current === s && s.playing;
      const ctx = s.context;
      function pump() {
        if (!active()) return;
        try {
          const horizon = ctx.currentTime + (seconds > 1 ? 0.44 : 0.318);
          while (s.next < count && (s.origin === null || s.origin + s.next * seconds < horizon)) {
            const chunk = s.render(s.next);
            const buffer = ctx.createBuffer(2, chunk.audio[0].length, RATE);
            buffer.copyToChannel(chunk.audio[0], 0);
            buffer.copyToChannel(chunk.audio[1], 1);
            const node = ctx.createBufferSource();
            node.buffer = buffer;
            node.connect(s.monitor?.bus ?? ctx.destination);
            if (s.origin === null) s.origin = ctx.currentTime + 0.077;
            const due = s.origin + seconds * s.next;
            if (due < ctx.currentTime) s.origin += ctx.currentTime - due + 0.01;
            node.start(s.origin + seconds * s.next);
            take.current.push(chunk);
            s.next++;
          }
        } catch {
          fail(s);
        }
      }
      function tick() {
        if (!active()) return;
        const t = Math.min(total, Math.max(0, ctx.currentTime - s.origin));
        elapsed.current = t;
        setTime(Math.floor(t));
        const i = Math.min(count - 1, Math.floor(t / seconds));
        const chunk = take.current[i];
        if (chunk && i !== s.shown) {
          s.shown = i;
          onFrame(chunk, i);
        }
        if (t >= total && s.next === count) {
          release();
          onEnd?.(chunk);
          setState("done");
          return;
        }
        s.animation = requestAnimationFrame(tick);
      }
      setState("running");
      pump();
      if (!active()) return;
      s.timer = setInterval(pump, 35);
      tick();
    } catch {
      fail(s);
    }
  }

  function saveTake(name) {
    const frames = Math.min(Math.floor(elapsed.current * RATE), take.current.length * Math.round(seconds * RATE));
    if (frames <= 0) return false;
    const bytes = wav(frames), data = new DataView(bytes.buffer);
    let offset = 44;
    for (const { audio } of take.current) {
      for (let j = 0; j < audio[0].length && offset < bytes.length; j++) {
        for (let c = 0; c < 2; c++) {
          data.setInt16(offset, Math.round(audio[c][j] * 32767), true);
          offset += 2;
        }
      }
    }
    download(new Blob([bytes], { type: "audio/wav" }), name + ".wav");
    return true;
  }
  const listen = (mode) => engine.current?.monitor?.listen(mode);
  return { state, time, total, toggle, stop, pause, saveTake, listen };
}
