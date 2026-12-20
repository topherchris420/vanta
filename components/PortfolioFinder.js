import { useEffect, useRef, useState } from "react";
import search from "../lib/portfolioSearch";
import practice from "../data/practice";
import shelf from "../data/experiments";
import { ExperimentEtching } from "./ExperimentEtching";
import directory from "../styles/Directory.module.css";
import styles from "../styles/Home.module.css";

const entries = search.buildDirectory(practice, shelf.experiments);

export default function PortfolioFinder({ links }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const results = useRef(null);
  const [query, setQuery] = useState("");
  const [ready, setReady] = useState(false);
  const [scope, setScope] = useState("all");
  const matches = search.searchDirectory(entries, query, scope);

  function reset() {
    setScope("all");
    setQuery("");
    results.current.scrollTop = 0;
  }

  function open() {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    modal.showModal();
    input.current.focus({ preventScroll: true });
    results.current.scrollTop = 0;
  }

  useEffect(() => {
    if (!dialog.current?.showModal) return;
    setReady(true);
    function shortcut(event) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" ||
          event.shiftKey || event.altKey || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      open();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  function navigate(event) {
    if (event.isComposing || event.nativeEvent.isComposing) return;
    // A native search field otherwise consumes Escape to clear its text.
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.current.close();
      return;
    }
    const field = event.target === input.current;
    const rows = Array.from(results.current.querySelectorAll("a"));
    if (field && event.key === "Enter") {
      event.preventDefault();
      rows[0]?.click();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!field && !rows.includes(event.target)) return;
    event.preventDefault();
    const index = rows.indexOf(event.target);
    const next = event.key === "ArrowDown" ? index + 1 : field ? rows.length - 1 : index - 1;
    (rows[next] || input.current).focus();
  }

  return (
    <>
      {ready && (
        <button type="button" className={styles.findButton} onClick={open}
          title="Explore the portfolio (Ctrl or ⌘ + K)" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          Explore
        </button>
      )}
      <dialog ref={dialog} className={styles.finder} aria-label="Explore the portfolio"
        onClose={reset} onKeyDown={navigate}
        onClick={event => {
          if (event.target === event.currentTarget || event.target.closest("a")) dialog.current.close();
        }}>
        <div className={styles.finderBody}>
          <nav aria-label="Page shortcuts">
            {links.map(link => <a href={link.href} key={link.href}>{link.label}</a>)}
            <button type="button" aria-label="Close search" onClick={() => dialog.current.close()}>×</button>
          </nav>
          <input type="search" value={query} ref={input} aria-label="Find a work or experiment"
            placeholder="Find a work or experiment" maxLength={120} autoComplete="off"
            onChange={event => { setQuery(event.target.value); results.current.scrollTop = 0; }} />
          <div className={directory.filters}>
            <div role="group" aria-label="Filter results">
              {["all", "work", "experiments"].map(kind => (
                <button key={kind} type="button" aria-pressed={scope === kind}
                  onClick={() => { setScope(kind); results.current.scrollTop = 0; }}>
                  {kind}
                </button>
              ))}
            </div>
            <div className={styles.finderCount} role="status">
              {matches.length} {matches.length === 1 ? "result" : "results"}
            </div>
          </div>
          <div className={styles.finderResults} ref={results}>
            {!matches.length && (
              <div className={directory.empty}>
                <p>Try a title, medium or topic.</p>
                <button type="button" onClick={() => { reset(); input.current.focus(); }}>
                  Clear search and filters
                </button>
              </div>
            )}
            {matches.map(item => (
              <a key={item.href} href={item.href} className={directory.result}>
                {item.kind === "experiments" && <ExperimentEtching href={item.href} />}
                <div>
                  <span>{item.group}</span>
                  <strong>{item.title}</strong>
                  <p>{item.summary}</p>
                </div>
                <i aria-hidden="true">{item.kind === "work" ? "↓" : "↗"}</i>
              </a>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
