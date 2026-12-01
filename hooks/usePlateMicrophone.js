import { useCallback, useEffect, useRef, useState } from "react";
import listening from "../lib/studio/listeningPlate";

const { SILENT_PLATE_INPUT, plateInput } = listening;

function release(session) {
  if (!session) return;
  window.clearInterval(session.interval);
  session.source?.disconnect();
  session.analyser?.disconnect();
  session.stream?.getTracks().forEach((track) => track.stop());
  session.context?.close().catch(() => {});
}

// Permission is requested only from the plate's own button. There is no
// recorder or outbound audio connection; the analyser has no speaker output.
export default function usePlateMicrophone(report) {
  const [status, setStatus] = useState("off");
  const [input, setInput] = useState(SILENT_PLATE_INPUT);
  const sessionRef = useRef(null);
  const reportRef = useRef(report);
  reportRef.current = report;

  const stop = useCallback((reason = "off") => {
    const session = sessionRef.current;
    sessionRef.current = null;
    release(session);
    reportRef.current(SILENT_PLATE_INPUT);
    setInput(SILENT_PLATE_INPUT);
    setStatus(reason);
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return;
    }

    const session = {};
    sessionRef.current = session;
    setStatus("requesting");
    try {
      const context = new Audio();
      session.context = context;
      // Start during the gesture (especially important on mobile Safari).
      const resumed = context.resume().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (sessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;
      await resumed;
      if (sessionRef.current !== session) return;
      if (context.state !== "running") {
        stop("unavailable");
        return;
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.55;
      const source = context.createMediaStreamSource(stream);
      session.source = source;
      session.analyser = analyser;
      source.connect(analyser);
      const spectrum = new Float32Array(analyser.frequencyBinCount);
      const waveform = new Float32Array(analyser.fftSize);
      session.interval = window.setInterval(() => {
        if (document.hidden || sessionRef.current !== session) return;
        analyser.getFloatFrequencyData(spectrum);
        analyser.getFloatTimeDomainData(waveform);
        const next = plateInput(spectrum, waveform, context.sampleRate, analyser.fftSize);
        const prior = session.last ?? SILENT_PLATE_INPUT;
        if (next.frequency === null && prior.frequency === null) return;
        if (next.frequency !== null && prior.frequency !== null &&
            Math.abs(next.frequency - prior.frequency) < 4 &&
            Math.abs(next.energy - prior.energy) < 0.035) return;
        session.last = next;
        setInput(next);
        reportRef.current(next);
      }, 150);
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", () => {
        if (sessionRef.current === session) stop("unavailable");
      }, { once: true }));
      setStatus("listening");
    } catch (error) {
      if (sessionRef.current === session) {
        stop(error?.name === "NotAllowedError" ? "denied" : "unavailable");
      }
    }
  }, [stop]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden && sessionRef.current) stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      const session = sessionRef.current;
      sessionRef.current = null;
      release(session);
      if (session) reportRef.current(SILENT_PLATE_INPUT);
    };
  }, [stop]);

  return { status, input, start, stop };
}
