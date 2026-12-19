// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfirmAction } from "./ConfirmAction";
import { notify, ToastRegion } from "./Toast";
import { Tooltip } from "./Tooltip";
import { allowNavigation, useFormChanges } from "../../lib/unsaved";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("coalesces duplicate toasts, expires transient notices independently and keeps loading dismissible", async () => {
  vi.useFakeTimers();
  await act(() => root.render(<ToastRegion />));
  await act(() => {
    notify("success", "Saved");
    notify("success", "Saved");
    notify("loading", "Working");
  });
  expect(host.querySelectorAll("li")).toHaveLength(2);
  await act(() => vi.advanceTimersByTime(4000));
  await act(() => {
    notify("warning", "Check the fields");
  });
  await act(() => vi.advanceTimersByTime(1001));
  expect(host.textContent).not.toContain("Saved");
  expect(host.textContent).toContain("Check the fields");
  await act(() => vi.advanceTimersByTime(6000));
  expect(host.querySelectorAll("li")).toHaveLength(1);
  await act(() => host.querySelector("button")!.click());
  expect(host.querySelector("li")).toBeNull();
});

it("groups notifications without nesting live regions or stealing focus", async () => {
  vi.useFakeTimers();
  await act(() =>
    root.render(
      <>
        <button>Save</button>
        <ToastRegion />
      </>,
    ),
  );
  const save = host.querySelector("button")!;
  save.focus();
  await act(() => {
    notify("info", "Checking");
    notify("error", "Retry");
    notify("error", "Retry");
  });
  expect(document.activeElement).toBe(save);
  const region = host.querySelector('section[aria-label="Notifications"]');
  expect(region?.querySelectorAll('ol [role="status"]')).toHaveLength(1);
  expect(region?.querySelectorAll('ol [role="alert"]')).toHaveLength(1);
  expect(host.querySelector("[aria-live]")).toBeNull();
  const close = region!.querySelectorAll("button")[1];
  await act(() => close.focus());
  await act(() => vi.advanceTimersByTime(9000));
  expect(document.activeElement).toBe(close);
  await act(() => close.click());
  expect(host.querySelector("li")).toBeNull();
  expect(document.activeElement).toBe(save);
});

it("requires confirmation, supports cancellation and blocks repeat requests during retry", async () => {
  let finish: (value: { data: boolean }) => void = () => {};
  const run = vi
    .fn()
    .mockResolvedValueOnce({ error: "Try again" })
    .mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  await act(() =>
    root.render(
      <ConfirmAction title="Close?" consequence="The listing closes." run={run}>
        Close listing
      </ConfirmAction>,
    ),
  );
  const open = () => act(() => host.querySelector("button")!.click());
  const confirm = () =>
    host.querySelectorAll("dialog button")[1] as HTMLButtonElement;
  await open();
  await act(() =>
    host.querySelector<HTMLButtonElement>("dialog button")!.click(),
  );
  expect(run).not.toHaveBeenCalled();
  await open();
  await act(() => confirm().click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(
    "Try again",
  );
  await act(() => {
    confirm().click();
    confirm().click();
  });
  expect(run).toHaveBeenCalledTimes(2);
  expect(confirm().getAttribute("aria-busy")).toBe("true");
  await act(() => finish({ data: true }));
  expect(host.querySelector("dialog")).toBeNull();
});

it("compares field values with the last saved submission, including edits during a request", async () => {
  let capture = () => () => {};
  function Form() {
    const changes = useFormChanges();
    capture = changes.capture;
    return (
      <form ref={changes.ref}>
        <input name="title" defaultValue="Initial" />
      </form>
    );
  }
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  await act(() => root.render(<Form />));
  const field = host.querySelector("input")!;
  const leave = () =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  expect(leave()).toBe(true);
  field.value = "Edit";
  expect(allowNavigation()).toBe(false);
  expect(leave()).toBe(false);
  field.value = "Initial";
  expect(allowNavigation()).toBe(true);
  field.value = "Submitted";
  const saved = capture();
  field.value = "Another edit";
  saved();
  expect(leave()).toBe(false);
  field.value = "Submitted";
  expect(leave()).toBe(true);
  expect(confirm).toHaveBeenCalledOnce();
});

it("links the focused term to its explanation and supports Escape and tap", async () => {
  await act(() =>
    root.render(
      <Tooltip text="Checked account ownership">
        <span>Verified</span>
      </Tooltip>,
    ),
  );
  const term = host.querySelector<HTMLElement>("[tabindex]")!;
  await act(() => term.focus());
  expect(
    document.getElementById(term.getAttribute("aria-describedby")!)
      ?.textContent,
  ).toBe("Checked account ownership");
  await act(() =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  await act(() => term.click());
  expect(document.querySelector('[role="tooltip"]')).toBeTruthy();
});
