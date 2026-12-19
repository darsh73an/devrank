// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ContactForm } from "./Form";
import { submitSupport } from "./actions";
vi.mock("./actions", () => ({ submitSupport: vi.fn() }));
it("prefills the account, selects the support category, and preserves a failed draft and opens the confirmed ticket", async () => {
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
    expect(
      [...host.querySelectorAll("optgroup")].map((group) => group.label),
    ).toEqual([
      "Developer support",
      "Recruiter support",
      "Report an issue",
      "General enquiries",
    ]);
    const category = host.querySelector("select")!;
    category.value = "Technical issues";
    const message = host.querySelector("textarea")!;
    message.value = "Preserve the draft.";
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
    expect(host.querySelector("textarea")?.value).toBe("Preserve the draft.");
    const reference = "d8311453-890d-4ae0-a3bb-a731ef3a2450";
    vi.mocked(submitSupport).mockResolvedValueOnce({ reference });
    await send();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      reference,
    );
    expect(host.querySelector('[role="status"] a')?.getAttribute("href")).toBe(
      "/contact/tickets?ticket=" + reference,
    );
    expect(vi.mocked(submitSupport).mock.calls.at(-2)?.[1]).toBe(
      vi.mocked(submitSupport).mock.calls.at(-1)?.[1],
    );
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("explains manual guest follow-up before submission", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const markup = renderToStaticMarkup(
    <ContactForm name="" email="" signedIn={false} />,
  );
  expect(markup).toContain("Staff may reply manually by email");
  expect(markup).toContain("no automated email or online tracking");
});
