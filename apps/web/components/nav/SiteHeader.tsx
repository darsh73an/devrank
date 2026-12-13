"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function SiteHeader({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = ref.current!;
    const style = document.documentElement.style;
    function measure() {
      style.setProperty(
        "--site-header-height",
        header.getBoundingClientRect().height + "px",
      );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => {
      observer.disconnect();
      style.removeProperty("--site-header-height");
    };
  }, []);
  return (
    <header ref={ref} className="site-header">
      {children}
    </header>
  );
}
