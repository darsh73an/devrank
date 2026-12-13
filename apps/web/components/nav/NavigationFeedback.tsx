"use client";

import { useLayoutEffect, useOptimistic, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavigationFeedback() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [pending, setPending] = useOptimistic(false);
  const lastPage = useRef<string | null>(null);

  useLayoutEffect(() => {
    function start(event: Event) {
      const url = new URL((event as CustomEvent<string>).detail, location.href);
      const destination = url.pathname + url.search;
      if (url.origin === location.origin && destination !== lastPage.current) {
        setPending(true);
      }
    }
    window.addEventListener("devrank:navigate", start);
    return () => window.removeEventListener("devrank:navigate", start);
  }, [setPending]);

  useLayoutEffect(() => {
    const previous = lastPage.current;
    lastPage.current = location.pathname + location.search;
    if (
      previous === null ||
      previous === lastPage.current ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    let animation: Animation | undefined;
    function enter() {
      if (document.querySelector("[data-route-loading]:not([hidden] *)"))
        return false;
      const content =
        document.querySelector("main .workspace-content") ??
        document.querySelector("main#main-content");
      animation = content?.animate(
        [
          { opacity: 0.75, transform: "translateY(5px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 175, easing: "ease-out" },
      );
      return true;
    }
    // A URL can commit with a streamed fallback before the page is ready.
    const observer = new MutationObserver(() => {
      if (enter()) observer.disconnect();
    });
    if (!enter())
      observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      animation?.cancel();
    };
  }, [pathname, search]);

  return (
    <div
      className="navigation-progress"
      data-pending={pending || undefined}
      aria-hidden="true"
    />
  );
}
