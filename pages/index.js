import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Head from "next/head";
import ChimeStage from "../components/ChimeStage";
import ErrorBoundary from "../components/ErrorBoundary";
import { ExperimentEtching } from "../components/ExperimentEtching";
import FrequencyRail from "../components/FrequencyRail";
import Intervals from "../components/Intervals";
import Navbar from "../components/Navbar";
import Plate from "../components/Plate";
import PortfolioFinder from "../components/PortfolioFinder";
import ProjectChannel from "../components/ProjectChannel";
import SignalConsole from "../components/SignalConsole";
import StudioWindow from "../components/StudioWindow";
import WhenNear from "../components/WhenNear";
import WorkIndex from "../components/WorkIndex";
import useSignalAudio from "../hooks/useSignalAudio";
import chordGeometry from "../lib/chordGeometry";
import homeFont from "../lib/homeFont";
import signalExperience from "../lib/signalExperience";
import practiceModel from "../lib/practice";
import practice from "../data/practice";
import shelf from "../data/experiments";
import workbench from "../lib/research/workbench";
import curatedKnowledge from "../data/research/curatedKnowledge.json";
import archive from "../styles/Archive.module.css";
import styles from "../styles/Home.module.css";

const DisplayPedestal = dynamic(() => import("../components/DisplayPedestal"), {
  ssr: false,
  loading: () => <ArchiveStill />,
});

// Holds the archive's place, and is the whole of it without scripts.
function ArchiveStill() {
  return (
    <div className={archive.displayPedestal}>
      <div className={archive.displayPedestalCanvas} data-webgl="fallback" aria-hidden="true" />
      <a className={archive.archiveEntry} href="/research">Cross into the atlas</a>
    </div>
  );
}

// The canonical content model lives in data/practice.js. This page only
// arranges it; nothing about a channel or a work is restated here.
const { channels: projectSections, works, threads, epigraph, now, dispatch, person } =
  practice;

const {
  CODA_ID,
  createCoda,
  resolvePreviewChannel,
  selectActiveChannel,
  shouldReleaseHeldThread,
  validateChannels,
} = signalExperience;
const { resolveDispatch, threadChannels, threadChord, threadsForWork, validatePractice } =
  practiceModel;

validateChannels(projectSections);
validatePractice(practice);

const worksById = new Map(works.map((work) => [work.id, work]));
const channelsById = new Map(projectSections.map((channel) => [channel.id, channel]));
const threadsById = new Map(threads.map((thread) => [thread.id, thread]));
const nowWork = worksById.get(now.work);
const dispatchLinks = resolveDispatch(dispatch, works);
const disciplineCount = workbench.DISCIPLINES.length - 1;
// Five notes, one chord: the footer sounds every channel at once.
const coda = createCoda(projectSections);
// Lengths, widths and figures, all worked out from the same five notes.
const geometry = chordGeometry.createChordGeometry(projectSections);
const channelIds = projectSections.map(({ id }) => id);
const harmonics = geometry.strings.map(({ harmonic }) => harmonic);
const tuned = (text) => chordGeometry.measureRun(text, geometry.unison);
const headlineEm =
  tuned("Five .") +
  chordGeometry.spellInWidths("notes", geometry)
    .reduce((sum, { letter, width }) => sum + chordGeometry.measureRun(letter, width), 0);

const collaborationHeadline = "Make something that resonates.";

const elsewhereLinks = [
  { label: "GitHub", href: "https://github.com/topherchris420" },
  { label: "Hugging Face", href: "https://huggingface.co/ciaochris" },
  { label: "Bandcamp", href: "https://chriswoodyard.bandcamp.com/" },
  {
    label: "Papers",
    href: "https://papers.ssrn.com/sol3/cf_dev/AbsByAuth.cfm?per_id=7684976",
  },
  { label: "Vers3Dynamics", href: "https://vers3dynamics.com/" },
];

const siteUrl = "https://mitpress.vercel.app";
const siteDescription =
  "Poems and physics, open research instruments, simulated worlds, paintings, and songs as Indigo People. The practice of Christopher Woodyard.";

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": `${siteUrl}/#person`,
      name: person.name,
      url: `${siteUrl}/`,
      email: `mailto:${person.email}`,
      description: person.summary,
      knowsAbout: [
        "Poetry",
        "Physics",
        "Biosignal instrumentation",
        "Time-series analysis",
        "Multi-agent research systems",
        "Simulation",
        "Painting",
        "Music",
      ],
      affiliation: {
        "@type": "Organization",
        name: person.lab.name,
        url: person.lab.url,
        description: "An open-source laboratory for resonant intelligence.",
      },
      sameAs: person.sameAs,
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#site`,
      name: "Vanta",
      url: `${siteUrl}/`,
      description: siteDescription,
      author: { "@id": `${siteUrl}/#person` },
    },
  ],
};

export default function Home() {
  const [scrollChannelId, setScrollChannelId] = useState("hero");
  const [previewChannelId, setPreviewChannelId] = useState(null);
  const [previewThreadId, setPreviewThreadId] = useState(null);
  const [heldThreadId, setHeldThreadId] = useState(null);
  const [struckId, setStruckId] = useState(null);
  const [recordingPlaying, setRecordingPlaying] = useState(false);
  const activeRecording = useRef(null);

  // Pause the other player and keep the chimes quiet even if its pause
  // event arrives after the new soundtrack has started.
  function onMediaPlay({ target }) {
    if (target.paused) return;
    const previous = activeRecording.current;
    activeRecording.current = target;
    if (previous && previous !== target) previous.pause();
    setRecordingPlaying(true);
  }

  function onMediaStop({ target }) {
    if (activeRecording.current !== target) return;
    activeRecording.current = null;
    setRecordingPlaying(false);
  }

  const effectiveChannelId = resolvePreviewChannel({
    scrollChannel: scrollChannelId,
    previewChannel: previewChannelId,
  });
  const activeThread = threadsById.get(previewThreadId ?? heldThreadId) ?? null;
  // What the instrument sounds as a chord, if anything: a tuned thread, or the
  // coda, which spans every channel. The rail, console, field and tone all
  // read this one value.
  const chord = useMemo(() => {
    if (activeThread) {
      return {
        id: "thread-" + activeThread.id,
        name: activeThread.name,
        channelIds: threadChannels(activeThread, works, projectSections),
        frequencies: threadChord(activeThread, works, projectSections),
      };
    }
    return effectiveChannelId === CODA_ID ? coda : null;
  }, [activeThread, effectiveChannelId]);
  const chordIds = chord ? chord.channelIds : [];
  // What the plate draws: a tuned thread, the channel in view, the chime last
  // struck, or all five together.
  const sounding = chord
    ? chord.channelIds
    : channelsById.has(effectiveChannelId)
      ? [effectiveChannelId]
      : struckId && effectiveChannelId === "hero"
        ? [struckId]
        : channelIds;
  const {
    soundEnabled,
    soundAvailable,
    enableSound,
    toggleSound,
    playFrequency,
    playChord,
    strumChord,
    stopFrequency,
  } = useSignalAudio();

  useEffect(() => {
    const nodes = Array.from(
      document.querySelectorAll("[data-signal-channel]")
    );
    if (!nodes.length || !("IntersectionObserver" in window)) {
      return undefined;
    }

    const visible = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          visible.set(entry.target.dataset.signalChannel, {
            id: entry.target.dataset.signalChannel,
            isIntersecting: entry.isIntersecting,
            intersectionRatio: entry.intersectionRatio,
            coverage: entry.intersectionRect.height,
            top: entry.boundingClientRect.top,
          });
        });
        setScrollChannelId((previous) =>
          selectActiveChannel(Array.from(visible.values()), previous)
        );
      },
      {
        rootMargin: "-34% 0px -44% 0px",
        // Channels are often taller than the band, so their ratio stays small;
        // a zero threshold still reports every entry and exit.
        threshold: [0, 0.05, 0.1, 0.2, 0.35, 0.5],
      }
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  // A held chord belongs to the place it was tuned. Scrolling into a channel or
  // the coda releases it, and Escape always does. Arriving in a rest zone does
  // not: the observer can report that arrival after the visitor has already
  // held a chord.
  useEffect(() => {
    if (shouldReleaseHeldThread(scrollChannelId, channelsById)) {
      setHeldThreadId(null);
    }
  }, [scrollChannelId]);

  useEffect(() => {
    if (!heldThreadId) return undefined;
    const release = (event) => {
      if (!event.defaultPrevented && event.key === "Escape") setHeldThreadId(null);
    };
    window.addEventListener("keydown", release);
    return () => window.removeEventListener("keydown", release);
  }, [heldThreadId]);

  useEffect(() => {
    // Leave the soundtrack or song alone while it plays.
    if (recordingPlaying) {
      stopFrequency();
      return undefined;
    }

    if (chord) {
      playChord(chord.frequencies);
      return stopFrequency;
    }

    const channel = channelsById.get(effectiveChannelId);
    if (!channel) return undefined;

    playFrequency(channel.frequency);
    return stopFrequency;
  }, [
    chord,
    effectiveChannelId,
    recordingPlaying,
    playChord,
    playFrequency,
    stopFrequency,
  ]);

  // A struck chime belongs to the hero; coming back finds the whole chord.
  useEffect(() => {
    if (scrollChannelId !== "hero") setStruckId(null);
  }, [scrollChannelId]);

  // Switching sound on where nothing is tuned would answer with silence, so
  // the instrument answers with its whole chord, once. Anywhere else, the note
  // or chord already sounding is the answer.
  const soundWasEnabled = useRef(false);
  useEffect(() => {
    const switchedOn = soundEnabled && !soundWasEnabled.current;
    soundWasEnabled.current = soundEnabled;
    if (
      switchedOn &&
      !chord &&
      !recordingPlaying &&
      !channelsById.has(effectiveChannelId)
    ) {
      strumChord(coda.frequencies);
    }
    // Only a change of the sound switch strums; tuning never does.
  }, [soundEnabled, strumChord]);

  const endChannelPreview = useCallback(() => setPreviewChannelId(null), []);
  const endThreadPreview = useCallback(() => setPreviewThreadId(null), []);
  const toggleHeldThread = useCallback(
    (id) => setHeldThreadId((current) => (current === id ? null : id)),
    []
  );
  const threadsForWorkId = useCallback((id) => threadsForWork(id, threads), []);

  return (
    <div className={`${homeFont.variable} ${styles.container}`}>
      <Head>
        <title>Christopher Woodyard — Vanta</title>
        <meta name="description" content={siteDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="author" content={person.name} />
        <link rel="canonical" href={`${siteUrl}/`} />

        <meta property="og:type" content="profile" />
        <meta property="og:site_name" content="Vanta" />
        <meta property="og:url" content={`${siteUrl}/`} />
        <meta property="og:title" content="Christopher Woodyard — Five notes. One chord." />
        <meta property="og:description" content={siteDescription} />
        <meta property="og:image" content={`${siteUrl}/og-vanta-edition.jpg`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta
          property="og:image:alt"
          content="Five notes. One chord. Christopher Woodyard's Vanta, with the Event Horizon Archive."
        />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content={`${siteUrl}/`} />
        <meta name="twitter:title" content="Christopher Woodyard — Five notes. One chord." />
        <meta name="twitter:description" content={siteDescription} />
        <meta name="twitter:image" content={`${siteUrl}/og-vanta-edition.jpg`} />

        <noscript>
          {/* No quotes: React would escape them, and a style is not unescaped. */}
          <style>{":root { --sand: url(/plate/hero.webp); }"}</style>
        </noscript>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </Head>

      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <Navbar Finder={PortfolioFinder}>
        <SignalConsole
          channels={projectSections}
          activeId={effectiveChannelId}
          soundEnabled={soundEnabled}
          soundAvailable={soundAvailable}
          thread={chord}
          chordSize={chordIds.length}
          onToggleSound={toggleSound}
        />
      </Navbar>
      <Plate ids={channelIds} harmonics={harmonics} sounding={sounding} />

      <main
        id="main-content" tabIndex={-1} className={styles.main}
        onPlayCapture={onMediaPlay} onPauseCapture={onMediaStop}
        onEndedCapture={onMediaStop} onErrorCapture={onMediaStop}
      >
        <section
          id="top"
          className={styles.hero}
          aria-labelledby="signal-title"
          data-signal-channel="hero"
        >
          <div className={styles.heroPlate} data-plate="hero" data-tilt="66" data-spin="1" aria-hidden="true" />
          <div className={styles.heroCopy}>
            <p className={styles.heroName}>captain of my soul</p>
            {/* "notes" is set with each letter at the width of its own string.
                "chord" has five letters too, and sets them all in unison. */}
            <h1 id="signal-title" className={styles.headline} style={{ "--headline-em": headlineEm.toFixed(3) }}>
              <span className={styles.visuallyHidden}>Five notes. One chord.</span>
              <span aria-hidden="true">
                Five{" "}
                {chordGeometry.spellInWidths("notes", geometry).map(({ letter, id, width }) => (
                  <span key={id} style={{ fontStretch: `${width}%` }}>{letter}</span>
                ))}.
              </span>
              <span aria-hidden="true">
                One{" "}
                {chordGeometry.spellInWidths("chord", geometry).map(({ letter, id, width }) => (
                  <span key={id} className={styles.unison} style={{ "--from": `${width}%` }}>{letter}</span>
                ))}.
              </span>
            </h1>
            <p className={styles.heroLead}>I make strange things and test whether they work.</p>
            <div className={styles.actions}>
              <a href="/studio" className={styles.primary}>Visit the 3D studio</a>
              <a href="#work" className={styles.quiet}>Browse the work</a>
              <button
                type="button"
                className={styles.quiet}
                aria-describedby="sound-entry-hint"
                onClick={() => {
                  enableSound();
                  const work = document.getElementById("work");
                  work?.scrollIntoView();
                  work?.focus({ preventScroll: true });
                }}
              >
                Browse with sound
              </button>
              <span id="sound-entry-hint" className={styles.visuallyHidden}>
                Plays the chord, then each channel&rsquo;s note.
              </span>
            </div>
          </div>
          <ChimeStage
            channels={projectSections}
            geometry={geometry}
            worksById={worksById}
            struckId={struckId}
            soundEnabled={soundEnabled}
            soundAvailable={soundAvailable}
            onEnable={enableSound}
            coda={coda}
            onChord={strumChord}
            onRelease={() => setStruckId(null)}
            recordingPlaying={recordingPlaying}
            onStrike={(channel) => {
              if (!recordingPlaying) strumChord([channel.frequency]);
              setStruckId(channel.id);
            }}
          />
        </section>

        <FrequencyRail
          channels={projectSections}
          geometry={geometry}
          activeId={effectiveChannelId}
          chordIds={chordIds}
          onPreview={setPreviewChannelId}
          onPreviewEnd={endChannelPreview}
        />

        <StudioWindow />

        <section id="the-last-light" className={styles.studioFilm} aria-labelledby="film-title">
          <div>
            <p className={styles.filmLabel}>Studio film · 0:26</p>
            <h2 id="film-title">The Last Light</h2>
            <p>Come for the art. Stay for the light.</p>
            <div className={styles.actions}>
              <a className={styles.quiet} href="/studio">Step inside Vanta.</a>
              <a className={styles.quiet} href="/films/the-last-light.mp4">Open MP4</a>
            </div>
          </div>
          <video
            controls playsInline preload="none" width="1280" height="544"
            src="/films/the-last-light.mp4" poster="/films/the-last-light.webp"
            aria-labelledby="film-title" aria-describedby="film-description"
          >
            <track kind="captions" srcLang="en" label="English" src="/films/the-last-light.vtt" />
          </video>
          <p id="film-description" className={styles.visuallyHidden}>
            A chime rings. Chrisw walks past his desk as sunlight glides across the oak floor.
            We pass a copper sculpture and see tire tracks on the terrace. The lake turns blue
            under the moon. Inside, the Archive glows above the darkened Hall.
          </p>
        </section>

        <section id="practice" className={styles.practice} aria-label="About Christopher Woodyard">
          <div>
            <p className={styles.practiceAsk}>The medium changes. The question usually doesn&rsquo;t:</p>
            <p className={styles.signalQuestion}>What happens if we actually try it?</p>
          </div>
          <div className={styles.practiceAbout}>
            <p>
              Research systems that keep their evidence. Artificial worlds
              where humans and AI play by the same rules. Experiments in
              physics, intelligence, perception, and resonance.
            </p>
            <p>
              And when code isn&rsquo;t the right medium, I write poems,
              paint, and make music as Indigo People.
            </p>
            <p className={styles.now}>
              <span>Now</span>
              <a href={`#work-${nowWork.id}`}>{now.text}</a>
              <a href="#lab-dispatch">See what’s new</a>
            </p>
            <nav className={styles.identityLinks} aria-label="Where the work lives">
              <a href={person.lab.url} target="_blank" rel="noopener noreferrer">
                Vers3Dynamics, the open lab
              </a>
              <a href={practice.rainObservatory} target="_blank" rel="noopener noreferrer">
                R.A.I.N. Observatory
              </a>
              <a href="https://github.com/topherchris420" target="_blank" rel="noopener noreferrer">
                Source
              </a>
            </nav>
          </div>
        </section>

        <section id="work" tabIndex={-1} className={styles.work} aria-label="Selected work">
          <WorkIndex
            channels={projectSections}
            geometry={geometry}
            worksById={worksById}
            activeId={chord ? null : effectiveChannelId}
            onPreview={setPreviewChannelId}
            onPreviewEnd={endChannelPreview}
          />
          {projectSections.map((project, index) => (
            <ProjectChannel
              key={project.id}
              project={project}
              index={index}
              geometry={geometry}
              active={!chord && effectiveChannelId === project.id}
              works={project.works.map((id) => worksById.get(id))}
              channelsById={channelsById}
              threadsForWork={threadsForWorkId}
              onPreview={setPreviewChannelId}
              onPreviewEnd={endChannelPreview}
            />
          ))}
        </section>

        <Intervals
          threads={threads}
          works={works}
          channels={projectSections}
          geometry={geometry}
          epigraph={epigraph}
          heldThreadId={heldThreadId}
          threadChannels={(thread) => threadChannels(thread, works, projectSections)}
          onPreview={setPreviewThreadId}
          onPreviewEnd={endThreadPreview}
          onToggleHold={toggleHeldThread}
        />

        <section id="experiments" className={styles.experiments} aria-labelledby="experiments-title">
          <div className={styles.sectionHead}>
            <h2 id="experiments-title">Try it yourself.</h2>
            <p>
              Eight plates in a loop. Each starts silent and ends by handing
              you the next. The last one leads back to the first.
            </p>
          </div>
          <nav className={styles.plates} aria-label="Interactive experiments">
            {shelf.experiments.map(({ href, title, action }, index) => (
              <a key={href} href={href}>
                <i aria-hidden="true" className={styles.plateEtching}>
                  <ExperimentEtching href={href} />
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </i>
                <strong>{title}</strong>
                <span>{action}</span>
              </a>
            ))}
          </nav>
        </section>

        <section id="lab-dispatch" className={styles.dispatch} aria-labelledby="lab-dispatch-title">
          <div className={styles.sectionHead}>
            <h2 id="lab-dispatch-title">From the lab bench.</h2>
          </div>
          <nav aria-label="Recent work and demos">
            {dispatchLinks.map(({ href, title, note }) => (
              <a key={href} href={href}>
                <strong>{title}</strong>
                <span>{note}</span>
              </a>
            ))}
          </nav>
        </section>

        <section
          className={styles.gateway}
          aria-labelledby="research-gateway-title"
          data-signal-channel="rest"
        >
          <div className={styles.gatewayCopy}>
            <h2 id="research-gateway-title">What the work stands on.</h2>
            <p>
              The papers and sources the work keeps returning to, his own
              preprints beside other people&rsquo;s. {curatedKnowledge.documents.length} records
              in {disciplineCount} disciplines, and every stated link says why
              it is there.
            </p>
            <nav aria-label="Research starting points">
              <a href="/research?q=Dynamic+Location+Theory"><strong>A theory, and the clocks that bound it</strong><span>Location</span></a>
              <a href="/research?q=DRR-WR-001"><strong>Which sensor moved first?</strong><span>Rhythm and lag</span></a>
              <a href="/research?q=Oversight"><strong>Who checks the record</strong><span>Oversight</span></a>
            </nav>
            <div className={styles.actions}>
              <a href="/research" className={styles.primary}>Enter the research atlas</a>
            </div>
            <p className={styles.gatewayNote}>A local catalog for discovery, not verification. Follow the original source before citing.</p>
          </div>
          <WhenNear className={styles.gatewayArchive} fallback={<ArchiveStill />}>
            <ErrorBoundary className={archive.displayPedestal}>
              <DisplayPedestal
                workCount={works.length}
                recordCount={curatedKnowledge.documents.length}
              />
            </ErrorBoundary>
          </WhenNear>
        </section>

        <footer id="contact" className={styles.coda} aria-label="Contact" data-signal-channel={CODA_ID}>
          <div className={styles.codaCopy}>
            <h2>{collaborationHeadline}</h2>
            <a href={`mailto:${person.email}`} className={styles.primary}>{person.email}</a>
            <nav className={styles.elsewhere} aria-label="Elsewhere">
              {elsewhereLinks.map((link) => (
                <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </nav>
            {/* What the sand beside this draws while all five notes sound
                (lib/plate/iris.js). */}
            <p className={styles.eyeNote}>
              The third eye, open to God. When all five notes sound, the sand
              takes the places of a pine cone&rsquo;s scales, each a golden angle on
              from the last. The pineal gland is named for that cone.
            </p>
            <div className={styles.colophon}>
              <p>
                Tuned to one chord: {coda.notes.join(" · ")}
                {coda.chordName && `, ${coda.chordName}`}. Its notes stand
                at {geometry.ratio.replaceAll(" ", "\u00a0")}, and so do the strings, the pictures and the
                letters on this page. Set in Science Gothic.
              </p>
              <p>
                {"©"} {new Date().getFullYear()} Christopher Woodyard. Built at
                Vers3Dynamics, the open lab.
              </p>
            </div>
          </div>
          <div className={styles.codaPlate} data-plate="coda" data-ring="1" data-spin="1" aria-hidden="true" />
        </footer>
      </main>
    </div>
  );
}
