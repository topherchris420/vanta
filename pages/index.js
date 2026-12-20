import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Head from "next/head";
import ChimeStage from "../components/ChimeStage";
import CustomCursor from "../components/CustomCursor";
import ErrorBoundary from "../components/ErrorBoundary";
import { ExperimentEtching } from "../components/ExperimentEtching";
import FrequencyRail from "../components/FrequencyRail";
import Intervals from "../components/Intervals";
import Navbar from "../components/Navbar";
import PortfolioFinder from "../components/PortfolioFinder";
import ProjectChannel from "../components/ProjectChannel";
import Reveal from "../components/Reveal";
import ScrollProgress from "../components/ScrollProgress";
import ScrollToTop from "../components/ScrollToTop";
import SignalConsole from "../components/SignalConsole";
import useSignalAudio from "../hooks/useSignalAudio";
import signalExperience from "../lib/signalExperience";
import practiceModel from "../lib/practice";
import practice from "../data/practice";
import shelf from "../data/experiments";
import workbench from "../lib/research/workbench";
import curatedKnowledge from "../data/research/curatedKnowledge.json";
import styles from "../styles/Home.module.css";

const VantaEffectNoSSR = dynamic(() => import("../components/VantaEffect"), {
  ssr: false,
});

const DisplayPedestalNoSSR = dynamic(
  () => import("../components/DisplayPedestal"),
  {
    ssr: false,
    // Hold the archive's place, so the stage never pops in beside the copy.
    loading: () => (
      <div
        className={`${styles.displayPedestal} ${styles.heroStage}`}
      >
        <div className={styles.displayPedestalCanvas} data-webgl="fallback" aria-hidden="true" />
        <a className={styles.archiveEntry} href="/research">Explore the research atlas <span aria-hidden="true">↗</span></a>
      </div>
    ),
  }
);

// The canonical content model lives in data/practice.js. This page only
// arranges it; nothing about a channel or a work is restated here.
const { channels: projectSections, works, threads, epigraph, now, dispatch, person } =
  practice;

const {
  CODA_ID,
  createCoda,
  createResonanceDetail,
  measureHeadlineEm,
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
const AMBER = "#e4b65c";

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
  const [recordingPlaying, setRecordingPlaying] = useState(false);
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
    // A recording is the one sound on the page that is not a tone; while it
    // plays, the instrument stays quiet.
    if (recordingPlaying) {
      stopFrequency();
      return undefined;
    }

    if (chord) {
      window.dispatchEvent(
        new CustomEvent("vanta:resonance", {
          detail: {
            channelId: chord.id,
            color: AMBER,
            frequency: chord.frequencies[0],
            intensity: 1,
          },
        })
      );
      playChord(chord.frequencies);
      return stopFrequency;
    }

    const channel = channelsById.get(effectiveChannelId);
    if (!channel) return undefined;

    window.dispatchEvent(
      new CustomEvent("vanta:resonance", {
        detail: createResonanceDetail(channel),
      })
    );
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
    <div className={styles.container}>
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

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </Head>

      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <CustomCursor />
      <ScrollProgress />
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
      <ErrorBoundary className={styles.background}>
        <VantaEffectNoSSR className={styles.background} />
      </ErrorBoundary>

      <main id="main-content" tabIndex={-1} className={styles.main}>
        <section
          id="top"
          className={styles.signalHero}
          aria-labelledby="signal-title"
          data-signal-channel="hero"
        >
          <div className={styles.heroHead}>
            <p className={styles.instrumentLabel}>
              Christopher Woodyard / captain of my soul
            </p>
            <h1 id="signal-title" className={styles.signalTitle}>
              <span>Five notes.</span> <span>One chord.</span>
            </h1>
          </div>
          <div className={styles.heroCopy}>
            <p className={styles.heroLead}>I make strange things and test whether they work.</p>
            <div className={styles.heroActions}>
              <a href="/studio" className={styles.signalPrimary}>
                Visit the 3D studio <span aria-hidden="true">↗</span>
              </a>
              <a href="#work" className={styles.heroQuiet}>
                Browse the work <span aria-hidden="true">↓</span>
              </a>
            </div>
            <div className={styles.heroListen}>
              <button
                type="button"
                className={styles.signalTextLink}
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
              <span id="sound-entry-hint">Play the chord, then each channel&rsquo;s note.</span>
            </div>
          </div>
          <ChimeStage
            className={styles.heroStage}
            channels={projectSections}
            worksById={worksById}
            soundEnabled={soundEnabled}
            soundAvailable={soundAvailable}
            onEnable={enableSound}
            coda={coda}
            onChord={strumChord}
            recordingPlaying={recordingPlaying}
            onStrike={channel => {
              if (!recordingPlaying) strumChord([channel.frequency]);
              window.dispatchEvent(new CustomEvent("vanta:resonance", {
                detail: createResonanceDetail(channel),
              }));
            }}
          >
            <ErrorBoundary className={styles.heroStage}>
              <DisplayPedestalNoSSR
                className={styles.heroStage}
                workCount={works.length}
                recordCount={curatedKnowledge.documents.length}
                onResonance={(detail) =>
                  window.dispatchEvent(
                    new CustomEvent("vanta:resonance", { detail })
                  )
                }
              />
            </ErrorBoundary>
          </ChimeStage>
          <a className={styles.editionCue} href="#practice">Scroll to tune <span aria-hidden="true">↓</span></a>
        </section>

        <FrequencyRail
          channels={projectSections}
          activeId={effectiveChannelId}
          chordIds={chordIds}
          onPreview={setPreviewChannelId}
          onPreviewEnd={endChannelPreview}
        />
        <section id="practice" className={styles.editionPractice} aria-label="About Christopher Woodyard">
          <a href="/studio" className={styles.studioPostcard}>
            <span className={styles.studioPostcardStill} aria-hidden="true" />
            <span className={styles.studioPostcardLabel}>
              <span>Inside the studio</span>
              <strong>Deus sive Natura</strong>
            </span>
          </a>
          <div className={styles.heroAbout}>
            <div className={styles.signalSummary}>
              <p>
                Research systems that keep their evidence. Artificial worlds
                where humans and AI play by the same rules. Experiments in
                physics, intelligence, perception, and resonance.
              </p>
              <p>
                And when code isn&rsquo;t the right medium, I write poems,
                paint, and make music as Indigo People.
              </p>
              <p>The medium changes. The question usually doesn&rsquo;t:</p>
              <p className={styles.signalQuestion}>
                What happens if we actually try it?
              </p>
            </div>
            <p className={styles.nowSignal}>
              <span className={styles.nowLabel}>Now</span>
              <a href={`#work-${nowWork.id}`}>{now.text}</a>
              <a href="#lab-dispatch">See what’s new <span aria-hidden="true">↓</span></a>
            </p>
            <nav
              className={styles.identityLinks}
              aria-label="Where the work lives"
            >
              <a
                href={person.lab.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Vers3Dynamics<span className={styles.identityNote}>, the open lab</span>
              </a>
              <a
                href={practice.rainObservatory}
                target="_blank"
                rel="noopener noreferrer"
              >
                R.A.I.N. Observatory
              </a>
              <a
                href="https://github.com/topherchris420"
                target="_blank"
                rel="noopener noreferrer"
              >
                Source
              </a>
            </nav>
          </div>
        </section>
        <section
          id="work"
          tabIndex={-1}
          className={styles.signalChannels}
          aria-label="Selected work"
        >
          <div className={styles.workIndex}>
            <div className={styles.workIndexLead}>
            <div className={styles.workIndexIntro}>
              <p className={styles.instrumentLabel}>Selected work / 01—05</p>
              <h2>Begin anywhere.</h2>
              <p>
                Choose a channel to explore it, or go straight to a piece by name.
              </p>
              <a className={styles.experimentJump} href="#experiments">
                Try a live experiment <span aria-hidden="true">↓</span>
              </a>
            </div>
            <nav className={styles.workIndexLinks} aria-label="Choose an instrument">
              {projectSections.map(project => {
                const { artifact } = project;
                const image = artifact.kind === "figure" ? artifact : artifact.panels?.[0];
                return (
                  <div className={styles.workRow} key={project.id}>
                    <a className={styles.workIndexName} href={`#signal-${project.id}`}>
                      <span className={styles.workTile} aria-hidden="true" data-channel={project.id}
                        style={image ? { backgroundImage: `url("${image.src}")` } : undefined}>
                        {artifact.kind === "quote" && "“"}
                      </span>
                      <span className={styles.workIndexNumber}>{project.number} <span>{project.note}</span></span>
                      {project.title}
                      <svg className={styles.workIndexArrow} aria-hidden="true" width="18" height="18"
                        viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M3 3 16 16M4 16H16V4" />
                      </svg>
                    </a>
                    <div className={styles.workIndexPreview}>
                      {project.works.map(id => <a href={`#work-${id}`} key={id}>{worksById.get(id).title}</a>)}
                    </div>
                  </div>
                );
              })}
            </nav>
            </div>
            <section id="lab-dispatch" aria-labelledby="lab-dispatch-title" className={`${styles.experimentShelf} ${styles.dispatchShelf}`}>
              <div>
                <p className={styles.instrumentLabel}>Recent work</p>
                <h3 id="lab-dispatch-title">From the lab bench.</h3>
              </div>
              <nav aria-label="Recent work and demos">
                {dispatchLinks.map(({ href, title, note }) => (
                  <a key={href} href={href}>
                    <strong>{title}</strong>
                    <span>{note}</span>
                    <span aria-hidden="true">↗︎</span>
                  </a>
                ))}
              </nav>
            </section>
            <div id="experiments" className={`${styles.experimentShelf} ${styles.experimentSeries}`}>
              <div>
                <p className={styles.instrumentLabel}>Open experiments</p>
                <h3>Try it yourself.</h3>
              </div>
              <nav aria-label="Interactive experiments">
                {shelf.experiments.map(({ href, title, action }, index) => (
                  <a key={href} href={href}>
                    <i aria-hidden="true" className={styles.editionPlate}>
                      <ExperimentEtching href={href} />
                      <span>{String(index + 1).padStart(2, "0")}</span>
                    </i>
                    <strong>{title}</strong>
                    <span>{action}</span>
                    <span aria-hidden="true">↗︎</span>
                  </a>
                ))}
                <p className={styles.seriesLoop}>
                  <strong>{String(shelf.experiments.length).padStart(2, "0")} → 01</strong>
                  Each plate starts silent and ends by handing you the next.
                  The last one leads back to the first.
                </p>
              </nav>
            </div>
          </div>
          {projectSections.map((project, index) => (
            <ProjectChannel
              key={project.id}
              project={project}
              index={index}
              active={!chord && effectiveChannelId === project.id}
              works={project.works.map((id) => worksById.get(id))}
              channelsById={channelsById}
              threadsForWork={threadsForWorkId}
              onPreview={setPreviewChannelId}
              onPreviewEnd={endChannelPreview}
              onPlaybackChange={setRecordingPlaying}
            />
          ))}
        </section>

        <Intervals
          threads={threads}
          works={works}
          channels={projectSections}
          epigraph={epigraph}
          heldThreadId={heldThreadId}
          threadChannels={(thread) => threadChannels(thread, works, projectSections)}
          onPreview={setPreviewThreadId}
          onPreviewEnd={endThreadPreview}
          onToggleHold={toggleHeldThread}
        />

        <section
          className={styles.researchGateway}
          aria-labelledby="research-gateway-title"
          data-signal-channel="rest"
        >
          <div className={styles.gatewayIntro}>
            <p className={styles.instrumentLabel}>Underneath / Research atlas</p>
            <h2 id="research-gateway-title">What the work stands on.</h2>
            <p>The papers and sources the work keeps returning to, his own
              preprints beside other people&rsquo;s. Every stated link says why
              it is there.</p>
            <a href="/research" className={styles.signalPrimary}>Enter the research atlas <span aria-hidden="true">→</span></a>
          </div>
          <div className={styles.gatewayIndex}>
            <div className={styles.gatewayStats}><span><strong>{curatedKnowledge.documents.length}</strong> indexed records</span><span><strong>{String(disciplineCount).padStart(2, "0")}</strong> disciplines</span></div>
            <nav aria-label="Research starting points">
              <a href="/research?q=Dynamic+Location+Theory"><span>01 / Location</span><strong>A theory, and the clocks that bound it</strong><span aria-hidden="true">→</span></a>
              <a href="/research?q=DRR-WR-001"><span>02 / Rhythm &amp; lag</span><strong>Which sensor moved first?</strong><span aria-hidden="true">→</span></a>
              <a href="/research?q=Oversight"><span>03 / Oversight</span><strong>Who checks the record</strong><span aria-hidden="true">→</span></a>
            </nav>
            <p>A local catalog for discovery, not verification. Follow the original source before citing.</p>
          </div>
        </section>

        <Reveal
          as="footer"
          id="contact"
          className={styles.signalFooter}
          aria-label="Contact"
          data-signal-channel={CODA_ID}
          style={{ "--title-em": measureHeadlineEm(collaborationHeadline) }}
        >
          <p className={styles.instrumentLabel}>Coda / Channel open</p>
          <h2>{collaborationHeadline}</h2>
          <a
            href={`mailto:${person.email}`}
            className={styles.signalPrimary}
          >
            {person.email}
          </a>
          <nav className={styles.footerLinks} aria-label="Elsewhere">
            {elsewhereLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className={styles.colophon}>
            <p>
              Tuned to one chord:{" "}
              <span className={styles.colophonNotes}>
                {coda.notes.join(" · ")}
              </span>
              {coda.chordName && `, ${coda.chordName}`}. Set in Syne and Space
              Grotesk.
            </p>
            <p>
              {"©"} {new Date().getFullYear()} Christopher Woodyard. Built at
              Vers3Dynamics, the open lab.
            </p>
          </div>
        </Reveal>
      </main>

      <ScrollToTop />
    </div>
  );
}
