import styles from "../../styles/Studio.module.css";

export default function StudioLight({ night, onChange }) {
  return (
    <button type="button" className={styles.studioLight} aria-pressed={night}
      title={night ? "Return to afternoon light" : "See the studio by moonlight"}
      onClick={() => onChange(!night)}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.8 14A9.2 9.2 0 0 1 10 3.2 9.2 9.2 0 1 0 20.8 14Z" fill={night ? "currentColor" : "none"} />
        <path d="M17 3v6m-3-3h6" />
      </svg>
      <span>After dark</span>
    </button>
  );
}
