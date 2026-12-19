// @vitest-environment jsdom
import { Inbox } from "../../app/(workspace)/notifications/Inbox";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NotificationChanges } from "../../lib/notifications";
import { NotificationBell } from "./NotificationBell";

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ userId: "fixture", sessionId: "session" }),
}));

vi.mock("../nav/GuardedLink", () => ({
  default: ({
    onNavigate,
    ...props
  }: React.ComponentProps<"a"> & { onNavigate?: () => void }) => (
    <a
      {...props}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.();
      }}
    />
  ),
}));

const item = {
  id: "notice-1",
  category: "evaluation",
  title: "Evaluation completed",
  message: "Your results are ready.",
  destination: "/candidate/dashboard",
  createdAt: "2026-12-14T00:00:00.000Z",
  readAt: null,
};
const reply = (data: unknown) => Response.json({ success: true, data });

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let hidden: boolean;
let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;

function button() {
  return host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
    if (init?.method === "PATCH") return reply({ changed: 1 });
    if (String(url).endsWith("unread-count")) {
      return reply({
        unreadCount: fetcher.mock.calls.some(
          (call) => call[1]?.method === "PATCH",
        )
          ? 0
          : 1,
      });
    }
    return reply({ items: [item], nextCursor: null });
  });
  vi.stubGlobal("fetch", fetcher);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("opens from a tap, closes on outside interaction and restores focus on Escape", async () => {
  await act(() =>
    root.render(
      <NotificationChanges>
        <NotificationBell />
      </NotificationChanges>,
    ),
  );
  expect(button().getAttribute("aria-label")).toBe("Notifications (1 unread)");
  await act(() => button().focus());
  expect(document.querySelector('[role="tooltip"]')).not.toBeNull();
  await act(() => button().click());
  const panel = document.getElementById(
    button().getAttribute("aria-controls")!,
  )!;
  expect(panel.getAttribute("data-open")).toBe("true");
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  expect(
    panel.querySelector('a[href="/candidate/dashboard"]')?.textContent,
  ).toContain("Unread");
  await act(() => panel.querySelector("a")!.focus());
  await act(() =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
  expect(button().getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button());
  await act(() => button().click());
  await act(() =>
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })),
  );
  expect(button().getAttribute("aria-expanded")).toBe("false");
});

it("marks an opened notification and refreshes the count as the bell closes", async () => {
  await act(() =>
    root.render(
      <NotificationChanges>
        <NotificationBell />
      </NotificationChanges>,
    ),
  );
  await act(() => button().click());
  await act(() =>
    host
      .querySelector<HTMLAnchorElement>('a[href="/candidate/dashboard"]')!
      .click(),
  );
  expect(
    fetcher.mock.calls.some(
      ([url, init]) =>
        url === "/api/notifications/notice-1/read" && init?.method === "PATCH",
    ),
  ).toBe(true);
  expect(button().getAttribute("aria-expanded")).toBe("false");
  expect(button().getAttribute("aria-label")).toBe("Notifications");
});

it("keeps the panel open and focus stable after marking all as read", async () => {
  await act(() =>
    root.render(
      <NotificationChanges>
        <NotificationBell />
      </NotificationChanges>,
    ),
  );
  await act(() => button().click());
  const markAll = Array.from(host.querySelectorAll("button")).find(
    (control) => control.textContent === "Mark all as read",
  )!;
  await act(() => {
    markAll.focus();
    markAll.click();
  });
  expect(button().getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(button());
  expect(button().getAttribute("aria-label")).toBe("Notifications");
});

it("pauses polling in hidden tabs, coalesces focus requests, and aborts on unmount", async () => {
  vi.useFakeTimers();
  await act(() =>
    root.render(
      <NotificationChanges>
        <NotificationBell />
      </NotificationChanges>,
    ),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  hidden = true;
  await act(() => document.dispatchEvent(new Event("visibilitychange")));
  await act(() => vi.advanceTimersByTimeAsync(120_000));
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockImplementationOnce(() => new Promise<Response>(() => {}));
  hidden = false;
  await act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await act(() => vi.advanceTimersByTimeAsync(120_000));
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(() => root.unmount());
  root = createRoot(host);
  expect(fetcher.mock.calls[1][1]?.signal?.aborted).toBe(true);
});

it.each([0, 3])(
  "uses the global count of %i for mark-all even in an empty filtered list",
  async (unreadCount) => {
    fetcher.mockImplementation(async (url) =>
      reply(
        String(url).endsWith("unread-count")
          ? { unreadCount }
          : { items: [], nextCursor: null },
      ),
    );
    await act(() =>
      root.render(
        <NotificationChanges>
          <NotificationBell />
          <Inbox />
        </NotificationChanges>,
      ),
    );
    const markAll = Array.from(host.querySelectorAll("button")).find(
      (control) => control.textContent?.trim() === "Mark all as read",
    )!;
    expect(markAll.disabled).toBe(unreadCount === 0);
    expect(
      fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith("unread-count"),
      ),
    ).toHaveLength(1);
  },
);
