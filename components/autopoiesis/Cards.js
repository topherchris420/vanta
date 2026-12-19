import { useEffect, useRef } from "react";
import styles from "../../styles/Autopoiesis.module.css";

// 2-up, cut down the middle. The crop marks fall outside the sampled square.
// Leave the screens untouched. Nothing from the performance is encoded here.
export default function Cards({ edition }) {
  const prints = useRef([]);
  useEffect(() => {
    function expose() {
      if (!edition.current) return;
      edition.current.sheets.forEach(({ image }, i) => {
        const canvas = prints.current[i];
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
      });
    }
    function release() {
      prints.current.forEach((canvas) => { if (canvas) canvas.width = 1; });
    }
    window.addEventListener("beforeprint", expose);
    window.addEventListener("afterprint", release);
    return () => {
      window.removeEventListener("beforeprint", expose);
      window.removeEventListener("afterprint", release);
    };
  }, [edition]);

  const lines = ["I kept the rest", "you said", "I gave you the song"];
  return (
    <section className={styles.cards} aria-hidden="true">
      <style media="print">{":root, html, body { color-scheme: light !important; background: white !important; }"}</style>
      {[0, 1].map((side) => (
        <article key={side}>
          <header><span>After <i>You</i></span><small>Autopoiesis · IX {side ? "B" : "A"}</small></header>
          <div className={styles.marks}><canvas ref={(node) => { prints.current[side] = node; }} /></div>
          <div className={styles.poem}>
            {(side ? [...lines].reverse() : lines).map((line) => <div key={line}>{line}</div>)}
          </div>
          <p>Mark a fold. Photograph the square.<br />In <i>After You</i>, choose “Read a photograph”.</p>
          <footer>Direction · C. Woodyard &nbsp; / &nbsp; Score &amp; print · Codex</footer>
        </article>
      ))}
    </section>
  );
}
