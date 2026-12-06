import Head from "next/head";
import ShareTags from "../components/ShareTags";
import styles from "../styles/Altma.module.css";

const title = "Altma: A Dialogue with the Unbecoming";
const plateSizes = "(max-width: 680px) 92vw, (max-width: 1216px) 55vw, 665px";

export default function Altma() {
  return <>
    <Head>
      <title>{`${title} | Vanta`}</title>
      <meta name="robots" content="noindex" />
    </Head>
    <ShareTags path="/altma" title={title}
      description="A short, silent encounter in Christopher Woodyard’s studio about unfinished work and the first light of morning." />
    <main className={styles.page}>
      <nav aria-label="Artwork navigation">
        <a href="/studio">← Return to the studio</a>
      </nav>
      <header className={styles.header}>
        <p className={styles.kicker}>DEUS SIVE NATURA / A WINDOW STUDY</p>
        <h1>Altma<span>A Dialogue with the Unbecoming</span></h1>
      </header>
      <section className={styles.encounter} aria-label="The encounter">
        <div className={styles.dialogue}>
          <p className={styles.kicker}>I. THE DESK</p>
          <p>At the far end of the studio, someone is still working.</p>
          <p>“What are you working on?”</p>
          <p>“Everything you haven’t finished.”</p>
        </div>
        <details className={styles.reveal}>
          <summary>
            <span className={styles.openLabel}>Leave a page unfinished</span>
            <span className={styles.closeLabel}>Return to the desk</span>
          </summary>
          <div className={styles.after}>
            <p className={styles.kicker}>II. THE WINDOW</p>
            <p>The desk is empty. The two figures sit beside the window as the first light crosses the floor.</p>
            <p>No one reaches for the page.</p>
          </div>
        </details>
        <figure className={styles.plate}>
          <img
            className={styles.lamplight}
            src="/art/altma/lamplight-720.webp"
            srcSet="/art/altma/lamplight-720.webp 720w, /art/altma/lamplight-1440.webp 1440w"
            sizes={plateSizes}
            width="1440" height="960"
            alt="By lamplight, Altma rests his cheek on one hand. Amber light catches his round glasses as his pencil hovers over an unfinished page."
          />
          <img
            className={styles.firstLight}
            src="/art/altma/first-light-720.webp"
            srcSet="/art/altma/first-light-720.webp 720w, /art/altma/first-light-1440.webp 1440w"
            sizes={plateSizes}
            width="1440" height="960"
            alt="Christopher and his double sit by the arched window, both with lifted twists, round glasses and a narrow goatee. One watches the other gaze over the Paris rooftops. The pencil lies on the page."
          />
          <figcaption>
            <span className={styles.openLabel}>01 / Lamplight</span>
            <span className={styles.closeLabel}>02 / First light</span>
          </figcaption>
        </figure>
      </section>
      <footer className={styles.footer}>An original fictional scene from Christopher Woodyard’s studio.</footer>
    </main>
  </>;
}
