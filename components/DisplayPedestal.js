import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { SRGBColorSpace, WebGLRenderer } from "three";
import styles from "../styles/Archive.module.css";
import displayPedestalModels from "../lib/displayPedestalModels.json";
import signalExperience from "../lib/signalExperience";
import { createEventHorizonArchive } from "../lib/eventHorizonArchive";
import { createExposure } from "../lib/blackHole/exposure";
import { supportsGas } from "../lib/blackHole/gas";
import { createFrameGovernor } from "../lib/studio/quality";
import {
  isMobileDevice,
  prefersReducedMotion,
  supportsWebGL,
} from "../lib/runtimeCapabilities";

const { resolveArchiveDetail, resolvePedestalMode, resolveWebGLPixelRatio } =
  signalExperience;

// The frame a static visitor is given. Far enough into the drift that the
// disk, its bent image, and a full length of infall are all in shot.
const STATIC_FRAME_SECONDS = 9.4;
const MAX_FRAME_DELTA = 1 / 24;
// Every pixel follows a ray of light, so pixels are what a slow machine gives
// up first. One that cannot manage half of them at a tolerable rate is shown the
// still instead. Nobody is moved back up: see createFrameGovernor.
const RESOLUTION_STEPS = [
  { scale: 1, slowFrameMs: 30 },
  { scale: 0.75, slowFrameMs: 30 },
  { scale: 0.5, slowFrameMs: 60 },
];
const governFrames = (step) =>
  createFrameGovernor({ slowFrameMs: RESOLUTION_STEPS[step].slowFrameMs, windowSize: 40, warmupFrames: 20 });

const DisplayPedestal = ({
  className = "",
  workCount = 0,
  recordCount = 0,
  onResonance = () => {},
}) => {
  const router = useRouter();
  const hostRef = useRef(null);
  const sceneApiRef = useRef(null);
  const modelIndexRef = useRef(0);
  const [modelIndex, setModelIndex] = useState(0);
  const [animate, setAnimate] = useState(false);
  const transitionRef = useRef(false);
  const activeModel = displayPedestalModels[modelIndex];

  const triggerPortalTransition = useCallback(() => {
    if (transitionRef.current) return;
    transitionRef.current = true;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const duration = mediaQuery.matches ? 0 : 420;

    window.dispatchEvent(
      new CustomEvent("vanta:portal-warp", {
        detail: { active: true, duration },
      })
    );

    setTimeout(() => {
      router.push("/research");
    }, duration);
  }, [router]);

  const swapModel = useCallback(
    (event) => {
      if (event) event.stopPropagation();
      const nextIndex =
        (modelIndexRef.current + 1) % displayPedestalModels.length;
      const nextModel = displayPedestalModels[nextIndex];
      modelIndexRef.current = nextIndex;
      setModelIndex(nextIndex);
      onResonance({
        channelId: "hero-model-" + nextIndex,
        color: nextModel.primary,
        frequency: [261.63, 329.63, 392, 440][nextIndex],
        intensity: 1,
      });
    },
    [onResonance]
  );

  const selectModel = useCallback(
    (index, event) => {
      if (event) event.stopPropagation();
      const nextModel = displayPedestalModels[index];
      if (!nextModel) return;
      modelIndexRef.current = index;
      setModelIndex(index);
      onResonance({
        channelId: "hero-model-" + index,
        color: nextModel.primary,
        frequency: [261.63, 329.63, 392, 440][index],
        intensity: 1,
      });
    },
    [onResonance]
  );

  useEffect(() => {
    modelIndexRef.current = modelIndex;
    sceneApiRef.current?.setModel(displayPedestalModels[modelIndex]);
  }, [modelIndex]);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.matchMedia("(max-width: 760px)");
    const sync = () => setAnimate(!motion.matches && !compact.matches && !isMobileDevice());
    sync();
    motion.addEventListener("change", sync);
    compact.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      compact.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return undefined;
    }

    // Capability check BEFORE WebGL context allocation
    const isMobile = isMobileDevice();
    const reducedMotion = prefersReducedMotion();
    const webglSupported = animate && supportsWebGL();

    if (!animate || isMobile || reducedMotion || !webglSupported) {
      host.dataset.webgl = "fallback";
      return undefined;
    }

    const mobileQuery = window.matchMedia
      ? window.matchMedia("(max-width: 720px)")
      : { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
    const motionQuery = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : { matches: false, addEventListener: () => {}, removeEventListener: () => {} };

    let renderer;
    try {
      renderer = new WebGLRenderer({
        antialias: false,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (error) {
      host.dataset.webgl = "fallback";
      console.warn("Unable to initialize the event horizon archive.", error);
      return undefined;
    }

    let resolution = 0;
    const pixelRatio = () =>
      resolveWebGLPixelRatio(window.devicePixelRatio, mobileQuery.matches) *
      RESOLUTION_STEPS[resolution].scale;

    renderer.setPixelRatio(pixelRatio());
    renderer.outputColorSpace = SRGBColorSpace;
    host.dataset.webgl = "active";
    host.appendChild(renderer.domElement);

    const archive = createEventHorizonArchive({
      detail: resolveArchiveDetail({
        isMobile: mobileQuery.matches,
        reducedMotion: motionQuery.matches,
      }),
      model: displayPedestalModels[modelIndexRef.current],
    });

    // Where the GPU can hold more light than a screen can, work in that light
    // and develop it at the end. Elsewhere the archive paints straight to screen.
    const exposure = supportsGas(renderer) ? createExposure() : null;
    archive.setLinearOutput(Boolean(exposure));
    let governor = governFrames(resolution);

    let frame = 0;
    let lastFrameTime = 0;
    let isInView = !("IntersectionObserver" in window);
    let visible = !document.hidden;
    let webglAvailable = true;

    const renderMode = () =>
      resolvePedestalMode({
        webglAvailable,
        reducedMotion: motionQuery.matches,
        inViewport: isInView,
        visible,
      });

    const stopLoop = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      lastFrameTime = 0;
    };

    const safeRender = () => {
      if (!webglAvailable) return;
      try {
        archive.develop();
        if (exposure) exposure.render(renderer, archive.scene, archive.camera);
        else renderer.render(archive.scene, archive.camera);
      } catch (error) {
        webglAvailable = false;
        host.dataset.webgl = "fallback";
        stopLoop();
        console.warn("Unable to render the event horizon archive.", error);
      }
    };

    // Reduced motion gets one composed frame rather than a frozen first frame,
    // so the still is the same picture the drift settles into.
    archive.settle(STATIC_FRAME_SECONDS);

    const resize = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      archive.resize(width, height);
      renderer.setSize(width, height, false);
      exposure?.setSize(width * renderer.getPixelRatio(), height * renderer.getPixelRatio());
      archive.setPixelRatio(renderer.getPixelRatio());
      if (renderMode() !== "continuous") safeRender();
    };

    const frameLoop = (now) => {
      if (renderMode() !== "continuous") {
        stopLoop();
        return;
      }

      // Clamped, so a backgrounded tab returning does not jump the drift.
      const frameMs = lastFrameTime ? now - lastFrameTime : 0;
      const delta = frameMs ? Math.min(frameMs / 1000, MAX_FRAME_DELTA) : 1 / 60;
      lastFrameTime = now;
      if (governor.sample(frameMs) === "down") {
        if (resolution === RESOLUTION_STEPS.length - 1) {
          webglAvailable = false;
          host.dataset.webgl = "fallback";
          stopLoop();
          return;
        }
        resolution += 1;
        governor = governFrames(resolution);
        renderer.setPixelRatio(pixelRatio());
        resize();
      }

      archive.update(delta);
      safeRender();

      if (renderMode() === "continuous") {
        frame = window.requestAnimationFrame(frameLoop);
      }
    };

    const syncLoop = () => {
      const mode = renderMode();
      if (mode === "continuous" && !frame) {
        frame = window.requestAnimationFrame(frameLoop);
      } else if (mode !== "continuous") {
        stopLoop();
        if (mode === "static") safeRender();
      }
    };

    const handlePortalWarp = (event) => {
      if (event?.detail?.active) {
        archive.ingestPulse();
      }
    };

    sceneApiRef.current = {
      setModel: (model) => {
        archive.setIndexModel(model);
        archive.ingestPulse();
        if (renderMode() !== "continuous") {
          // Let the new index finish materialising before the still is taken.
          archive.settle(1.2);
          safeRender();
        }
      },
      setHover: (value) => {
        archive.setHover(value);
        if (renderMode() !== "continuous") safeRender();
      },
      setPointer: (x, y) => {
        archive.setPointer(x, y);
      },
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const onMotionChange = () => syncLoop();

    const onVisibilityChange = () => {
      visible = !document.hidden;
      syncLoop();
    };

    const onMobileChange = () => {
      renderer.setPixelRatio(pixelRatio());
      resize();
      syncLoop();
    };

    const visibilityObserver =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            ([entry]) => {
              isInView = entry?.isIntersecting ?? true;
              syncLoop();
            },
            { threshold: 0.05 }
          )
        : null;

    window.addEventListener("vanta:portal-warp", handlePortalWarp);
    motionQuery.addEventListener("change", onMotionChange);
    mobileQuery.addEventListener("change", onMobileChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    visibilityObserver?.observe(host);
    syncLoop();
    archive.ignite(renderer);

    return () => {
      stopLoop();
      window.removeEventListener("vanta:portal-warp", handlePortalWarp);
      motionQuery.removeEventListener("change", onMotionChange);
      mobileQuery.removeEventListener("change", onMobileChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      visibilityObserver?.disconnect();
      resizeObserver.disconnect();
      sceneApiRef.current = null;
      host.dataset.webgl = "fallback";
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      archive.dispose();
      exposure?.dispose();
      renderer.dispose();
    };
  }, [animate]);

  const crossIntoAtlas = (event) => {
    event.stopPropagation();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        hostRef.current?.dataset.webgl !== "active") return;
    event.preventDefault();
    triggerPortalTransition();
  };

  const handlePointerMove = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    sceneApiRef.current?.setPointer(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      ((event.clientY - bounds.top) / bounds.height) * 2 - 1
    );
  };

  return (
    // The stage itself is a pointer shortcut into the atlas; the keyboard and
    // assistive-technology path is the explicit link in the HUD, so no control
    // is ever nested inside another.
    <div
      className={`${styles.displayPedestal} ${className}`.trim()}
      onClick={triggerPortalTransition}
      onPointerMove={handlePointerMove}
      onPointerEnter={() => sceneApiRef.current?.setHover(true)}
      onPointerLeave={() => {
        sceneApiRef.current?.setHover(false);
        sceneApiRef.current?.setPointer(0, 0);
      }}
    >
      <div ref={hostRef} className={styles.displayPedestalCanvas} data-webgl="fallback"
        data-model={modelIndex} aria-hidden="true" />
      <svg className={styles.archiveReticle} viewBox="0 0 600 460" aria-hidden="true">
        <circle cx="300" cy="230" r="193" strokeDasharray="1 8" />
        <circle cx="300" cy="230" r="168" strokeDasharray="60 40 2 30" />
        <path d="M20 230h32m-16-16v32m512-16h32m-16-16v32" />
      </svg>
      <p className={styles.displayPedestalCaption}>
        <span>Event Horizon Archive</span>
        {workCount} works, {recordCount} sources, one surface
      </p>
      <div className={styles.displayPedestalHud}>
        <button
          type="button"
          className={styles.displayPedestalModelBtn}
          onClick={swapModel}
          aria-label={`Index model: ${activeModel.label}. Write the next model to the horizon.`}
        >
          {activeModel.label}
        </button>
        <a
          href="/research"
          className={styles.displayPedestalCross}
          onClick={crossIntoAtlas}
        >
          Cross into the atlas <span aria-hidden="true">→</span>
        </a>
        <span className={styles.displayPedestalSwatches}>
          {displayPedestalModels.map((model, index) => (
            <button
              type="button"
              key={model.label}
              className={`${styles.displayPedestalSwatch} ${
                index === modelIndex ? styles.displayPedestalSwatchActive : ""
              }`}
              style={{ "--swatch": model.primary }}
              onClick={(e) => selectModel(index, e)}
              aria-label={`Index model ${model.label}`}
              aria-pressed={index === modelIndex}
            />
          ))}
        </span>
      </div>

    </div>
  );
};

export default DisplayPedestal;
