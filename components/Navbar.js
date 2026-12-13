import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import HorizonMark from "./HorizonMark";
import styles from "../styles/Home.module.css";

const navLinks = [
  { label: "Work", href: "#work" },
  { label: "Studio", href: "/studio" },
  { label: "Research", href: "/research" },
  { label: "Contact", href: "#contact" },
];

const Navbar = ({ Finder, children }) => {
  const { pathname } = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [activeHref, setActiveHref] = useState("");
  const destination = (href) => (href.startsWith("/") || pathname === "/" ? href : "/" + href);

  useEffect(() => {
    let frameId = 0;
    const onScroll = () => {
      if (!frameId) {
        frameId = window.requestAnimationFrame(() => {
          setScrolled(window.scrollY > 24);
          frameId = 0;
        });
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  // Highlight the nav link whose section currently crosses the middle band
  // of the viewport; no link is highlighted while the hero is in view.
  useEffect(() => {
    if (pathname !== "/" || !("IntersectionObserver" in window)) {
      return;
    }

    const sections = navLinks
      .filter((link) => link.href.startsWith("#"))
      .map((link) => document.querySelector(link.href))
      .filter(Boolean);

    if (sections.length === 0) {
      return;
    }

    const visibility = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          visibility.set(`#${entry.target.id}`, entry.isIntersecting);
        });
        const current = navLinks.find((link) => visibility.get(link.href));
        setActiveHref(current ? current.href : "");
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <header className={`${styles.nav} ${scrolled ? styles.navScrolled : ""}`}>
      <a
        href={destination("#top")}
        className={styles.brand}
      >
        {/* Only one form of the name is displayed at a time, so the link is
            announced with the words a visitor can see (and say to voice
            control), followed by where it goes. */}
        <HorizonMark className={styles.brandLogo} />
        <span className={styles.brandFull}>Christopher Woodyard</span>
        <span className={styles.brandShort}>
          C<span className={styles.brandMark}>.</span> Woodyard
        </span>
        <span className={styles.visuallyHidden}>, back to top</span>
      </a>
      <nav className={styles.navLinks} aria-label="Primary">
        {navLinks.map((link) => {
          const within =
            activeHref === link.href ||
            (link.href.startsWith("/") && pathname.startsWith(link.href + "/"));
          const current = pathname === link.href ? "page" : within ? "location" : undefined;
          return (
            <a
              key={link.href}
              href={destination(link.href)}
              className={`${styles.navLink} ${current ? styles.navLinkActive : ""}`.trim()}
              aria-current={current}
            >
              {link.label}
            </a>
          );
        })}
      </nav>
      {Finder && <Finder links={navLinks} />}
      {children}
    </header>
  );
};

export default Navbar;
