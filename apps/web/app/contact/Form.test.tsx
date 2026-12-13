// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ContactForm } from "./Form";
import { submitSupport } from "./actions";
vi.mock("./actions", () => ({ submitSupport: vi.fn() }));
it("prefills the account, selects the support category, and renders errors and confirmation as text", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div"),
    root = createRoot(host);
  try {
    await act(() =>
      root.render(
        <ContactForm name="Fixture" email="fixture@example.test" signedIn />,
      ),
    );
    expect(host.querySelector<HTMLInputElement>("input[readonly]")?.value).toBe(
      "fixture@example.test",
    );
    await act(() => host.querySelectorAll("button")[2].click());
    expect(host.querySelector("select")?.value).toBe("Technical issues");
    const send = () =>
      act(async () => {
        host
          .querySelector("form")!
          .dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          );
      });
    vi.mocked(submitSupport).mockResolvedValueOnce({ error: "Please retry" });
    await send();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Please retry",
    );
    vi.mocked(submitSupport).mockResolvedValueOnce({
      reference: "<script>sample</script>",
    });
    await send();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      "<script>sample</script>",
    );
    expect(host.querySelector("script")).toBeNull();
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
