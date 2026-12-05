import ExperimentHead from "../components/ExperimentHead";
import styles from "../styles/Umbra.module.css";

// One illustration, two impressions. All the interaction belongs to <details>,
// so the artwork works without WebGL, scripts, an account, or an audio device.
function WindowPrint() {
  return (
    <svg className={styles.print} viewBox="0 0 720 515" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="umbra-night" x2="0" y2="1">
          <stop stopColor="#161e31" />
          <stop offset="1" stopColor="#535a68" />
        </linearGradient>
        <linearGradient id="umbra-dawn" x2="0" y2="1">
          <stop stopColor="#4f4e63" />
          <stop offset=".69" stopColor="#b97568" />
          <stop offset="1" stopColor="#e7b781" />
        </linearGradient>
        <pattern id="umbra-wall" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M1 0v8m4-3v1" stroke="#e2b381" strokeOpacity=".11" strokeWidth=".7" />
        </pattern>
        <pattern id="umbra-screen" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="2" r=".62" fill="#1e1820" opacity=".34" />
        </pattern>
        <clipPath id="umbra-glass"><path d="M479 354V118a98 98 0 0 1 196 0v236Z" /></clipPath>
        {/* The same hair contour, round frames, and short chin line reappear
            in two views. These are ink shapes, not an embedded photograph. */}
        <g id="umbra-hair">
          <path d="M9 54C3 53 2 48 6 45C0 44 1 38 5 37C0 32 3 28 8 27
            C2 23 8 18 14 20C12 15 19 13 25 15C26 10 32 10 34 12
            C32 7 37 3 39 2C45 4 48 10 50 14C55 9 62 11 64 16
            C71 16 75 21 73 25C80 26 83 31 79 35C85 37 83 42 78 44
            C82 48 77 53 73 52L68 45C61 35 56 32 48 32C37 31 29 36 25 43
            L22 52C18 56 15 52 9 54Z" fill="currentColor" />
          <path d="M48 16Q62 1 72 11Q76 15 77 20" fill="none" stroke="currentColor"
            strokeWidth="3.8" strokeLinecap="round" />
        </g>
        <g id="umbra-profile">
          <path d="M18 40Q18 29 40 28Q62 28 65 45l1 9 10 13-9 4
            -3 12q-4 5-13 6l-1 14H24l5-18Q16 76 18 40Z"
            fill="currentColor" stroke="#896452" strokeWidth="1.3" />
          <use href="#umbra-hair" transform="translate(-2 0) scale(.89 1)" />
          <path d="M38 47l13 2m-1 0q8-4 17 0m-17 0q-2 16 9 16q9 0 9-15"
            fill="none" stroke="#e2b781" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M55 75q4-2 8-1m-17 8q7 3 13-1"
            fill="none" stroke="#b28265" strokeWidth="1.4" strokeLinecap="round" />
        </g>
        <g id="umbra-three-quarter">
          <path d="M20 42Q22 30 46 29Q67 28 73 44l-1 23Q70 81 58 89l-1 14H29
            l4-16Q20 77 19 62Z" fill="#513743" stroke="#936c59" strokeWidth="1.2" />
          <use href="#umbra-hair" />
          <path d="M42 49q6-3 13 1m-25 5-10-3m7-2q8-4 16 0-1 14-8 14-8 0-8-14Z
            m28 0q9-4 17 0-1 14-9 14-8 0-8-14Z"
            fill="none" stroke="#e2b781" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M45 76q7-3 13 0m-15 7q6 3 13 0" fill="none" stroke="#c58e70"
            strokeWidth="1.4" strokeLinecap="round" />
        </g>
      </defs>
      <rect width="720" height="515" fill="#392c31" />
      <rect width="720" height="365" fill="url(#umbra-wall)" />
      <path d="M0 354h720v161H0z" fill="#271e27" />
      <path d="M0 375h720M0 403h720M0 444h720M0 498h720M217 376 150 515M401 375l-7 140M576 376l74 139"
        stroke="#704e43" strokeWidth="1.6" opacity=".65" />
      <path d="M63 65h354v203H63z" fill="#25212a" stroke="#b48a64" strokeWidth="3" />
      <path d="M71 126h338M71 186h338M71 254h338" stroke="#9c694e" strokeWidth="5" />
      <g fill="#7d4d48" stroke="#322431" strokeWidth="2">
        <path d="M83 80h13v44H83z M99 89h12v35H99z M116 75h14v49h-14Z M134 84h13v40h-13z M149 78h12v46h-12z M172 84l20-4 9 44h-20z
          M221 91h15v33h-15z M240 72h10v52h-10z M256 78h17v46h-17z M278 86h13v38h-13z M326 82h13v42h-13z M342 84h12v40h-12z M358 92h16v32h-16z
          M85 144h16v40H85z M107 132h11v52h-11z M123 140h17v44h-17z M146 141h13v43h-13z M164 151h21v33h-21z M201 141h14v43h-14z
          M335 142h11v42h-11z M352 135h17v49h-17z M374 149h13v35h-13z" />
      </g>
      <path d="M112 235h68v6h-68zm-14 8h94v8H98zm174-78h53v6h-53zm10 9h47v7h-47z"
        fill="#b39474" opacity=".75" />
      <g clipPath="url(#umbra-glass)">
        <rect x="474" width="206" height="360" fill="url(#umbra-night)" />
        <rect className={styles.dawn} x="474" width="206" height="360" fill="url(#umbra-dawn)" />
        <circle cx="612" cy="101" r="17" fill="#eed6ae" opacity=".8" className={styles.moon} />
        <circle cx="608" cy="242" r="34" fill="#f6cf90" className={styles.dawn} />
        <path d="M475 282h18v-29h16v-9h10v11h14v32h11v-19l19-26 22 24v39h18v-36h16v-14h6v14h13v-19h15v-10h5v15h12v-21h17v116H470z"
          fill="#262631" />
        <path d="M512 272v7m46 2v8m14-8v8m68-4v6m17-13v9" stroke="#cb926a" strokeWidth="2" />
        <rect x="478" width="200" height="357" fill="url(#umbra-screen)" />
      </g>
      <path d="M479 354V118a98 98 0 0 1 196 0v236ZM577 23v331M479 180h196M479 272h196"
        fill="none" stroke="#1d1922" strokeWidth="8" />
      <path d="M468 356h219v10H468z" fill="#b18261" />
      <path className={styles.dawn} d="M543 366h122l55 88v61H454z" fill="#d78e60" opacity=".24" />
      <g className={styles.lamp}>
        <circle cx="113" cy="282" r="109" fill="#df9b5c" opacity=".1" />
        <path d="M86 296h51l-9-29H96z" fill="#efb570" />
        <path d="M111 296v35m-18 0h36" stroke="#a57550" strokeWidth="4" />
      </g>
      <path d="M53 332h335l-14 22H68zM76 352h12v101H76zM358 352h12v101h-12z" fill="#77483b" />
      <path d="M54 332h333" stroke="#c09268" strokeWidth="3" />
      <path className={styles.manuscripts} d="m145 330 18-9 47 3 23-8 24 10-12 6h-98z"
        fill="#d5b087" />
      <path d="m265 330 10-10 45 2-6 10h-49z" fill="#e4c39a" />
      <path d="m280 324 13 1m-17 2 21 1" stroke="#876955" strokeWidth=".8" />
      <path d="M235 369h82v15h-82zM238 379h9v78h-9zm66 0h9v78h-9zM305 333h11v39h-11z"
        fill="#493039" />
      <g className={styles.atDesk} color="#211b25">
        <path d="M215 357q-13-52 18-76l26-13 19 28-11 17-36 29 54 24-12 16-66-19z"
          fill="currentColor" stroke="#6a493e" strokeWidth="2" />
        <path d="m244 291-20 28 49 2 1 8-61-1-5-6 18-34z" fill="#342531" />
        <path d="m258 319 28 4 9 5h-35z" fill="#bc835f" />
        <use href="#umbra-profile" transform="translate(213 206) scale(.77)" />
      </g>
      <g className={styles.byWindow}>
        <path d="M536 397h102v10H536z M547 405h7v54h-7zm77 0h7v54h-7z" fill="#755247" />
        <g color="#292432">
          <path d="M553 397q-13-52 16-56l20 9-1 35 18 17-14 13-45-13z" fill="currentColor" />
          <use href="#umbra-three-quarter" transform="translate(542 285) scale(.69)" />
        </g>
        <g color="#422c37">
          <path d="M608 402q-5-49 19-55l22 10-3 28 18 18-13 12-44-11z" fill="currentColor" />
          <use href="#umbra-profile" transform="translate(608 294) scale(.6)" />
        </g>
      </g>
      <rect x="9" y="9" width="702" height="497" rx="1" fill="none" stroke="#c0956b" strokeOpacity=".55" />
    </svg>
  );
}

export default function Umbra() {
  return <>
    <ExperimentHead href="/umbra" />
    <main className={styles.page}>
      <nav aria-label="Artwork navigation">
        <a href="/studio">← Return to the studio</a>
        <a href="/#experiments">Open experiments</a>
      </nav>
      <header className={styles.header}>
        <p className={styles.kicker}>DEUS SIVE NATURA / A WINDOW STUDY</p>
        <h1>UMBRA<span>A Dialogue with the Unbecoming</span></h1>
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
          <WindowPrint />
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
