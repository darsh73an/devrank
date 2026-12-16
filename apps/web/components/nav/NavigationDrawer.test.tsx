// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NavigationDrawer } from "./NavigationDrawer";

it("opens the modal, restores trigger focus on Escape, and closes on selection and outside interaction", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(() =>
      root.render(
        <NavigationDrawer label="Candidate workspace">
          {(close) => <button onClick={close}>Choose destination</button>}
        </NavigationDrawer>,
      ),
    );
    const dialog = host.querySelector("dialog")!;
    const trigger = host.querySelector<HTMLButtonElement>("[aria-controls]")!;
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event("close"));
    };
    for (const dismiss of [
      () => dialog.dispatchEvent(new Event("cancel", { cancelable: true })),
      () => dialog.querySelectorAll("button")[1].click(),
      () => dialog.click(),
    ]) {
      await act(() => trigger.click());
      expect(dialog.open).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      dialog.querySelector("button")?.focus();
      await act(() => {
        dismiss();
      });
      expect(dialog.open).toBe(false);
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(trigger);
    }
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
