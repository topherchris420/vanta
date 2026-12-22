import { useEffect, useRef, useState } from "react";

// Holds back something heavy until the visitor is about to reach it. The
// fallback is real content and stands on its own without scripts.
export default function WhenNear({ children, fallback, className, margin = "500px" }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: margin });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [margin]);

  return <div ref={ref} className={className}>{near ? children : fallback}</div>;
}
