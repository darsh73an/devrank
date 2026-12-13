// @vitest-environment jsdom
import { act, startTransition } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { onRouterTransitionStart } from "../../instrumentation-client";
import { NavigationFeedback } from "./NavigationFeedback";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

it.each([
  ["/contact/tickets", true],
  ["/?tab=jobs", true],
  ["/#section", false],
  ["/", false],
  ["https://example.org/contact", false],
] as const)(
  "tracks the React transition to %s until it settles",
  async (href, expected) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const host = document.createElement("div");
    const root = createRoot(host);
    let finish!: () => void;
    const transition = new Promise<void>((resolve) => {
      finish = resolve;
    });
    try {
      await act(() => root.render(<NavigationFeedback />));
      await act(() => {
        startTransition(async () => {
          onRouterTransitionStart(href);
          await transition;
        });
      });
      const bar = host.querySelector(".navigation-progress")!;
      expect(bar.hasAttribute("data-pending")).toBe(expected);
      await act(async () => finish());
      expect(bar.hasAttribute("data-pending")).toBe(false);
    } finally {
      finish();
      await act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);
