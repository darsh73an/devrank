"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function PublicProfileHistory({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function hideSnapshot(event: PageTransitionEvent) {
      if (event.persisted && content.current) content.current.hidden = true;
    }
    function reloadSnapshot(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pagehide", hideSnapshot);
    window.addEventListener("pageshow", reloadSnapshot);
    return () => {
      window.removeEventListener("pagehide", hideSnapshot);
      window.removeEventListener("pageshow", reloadSnapshot);
    };
  }, []);
  return <div ref={content}>{children}</div>;
}
