// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  NOTIFICATION_EVENTS_BY_ROLE,
  type CandidateConsentState,
  type PlatformAccount,
} from "@devrank/contracts";
import { allowNavigation } from "../../../../lib/unsaved";
import { ThemeProvider } from "../../../../lib/theme";
import {
  saveConsents,
  linkAccount,
  unlinkAccount,
  issueChallenge,
} from "../../candidate/onboarding/actions";
import { ConnectedSettings, PrivacySettings } from "./PrivacyAndPlatforms";
import { AppearanceSettings, NotificationSettings } from "./Preferences";
import { saveNotificationPreferences } from "./actions";

vi.mock("./actions", () => ({ saveNotificationPreferences: vi.fn() }));
vi.mock("../../candidate/onboarding/actions", () => ({
  saveConsents: vi.fn(),
  linkAccount: vi.fn(),
  unlinkAccount: vi.fn(),
  issueChallenge: vi.fn(),
}));
vi.mock("../../candidate/dashboard/actions", () => ({}));
vi.mock("../../candidate/profile/actions", () => ({}));

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "confirm").mockReturnValue(false);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  localStorage.clear();
  document.documentElement.classList.remove("light", "dark");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string, scope: ParentNode = host) => {
  const found = [...scope.querySelectorAll("button")].find(
    (item) =>
      (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name,
  );
  if (!found) throw new Error(`Missing button ${name}`);
  return found;
};
const input = (selector: string) =>
  host.querySelector<HTMLInputElement>(selector)!;
const click = (name: string, scope?: ParentNode) =>
  act(async () => button(name, scope).click());

it("retains failed preference edits, prevents concurrent submissions and clears the navigation guard on save", async () => {
  await act(() =>
    root.render(
      <NotificationSettings
        initial={{ supportTicketReplies: false }}
        available={NOTIFICATION_EVENTS_BY_ROLE.admin}
      />,
    ),
  );
  expect(host.querySelectorAll("input")).toHaveLength(1);
  expect(host.textContent).toContain(
    "Choose which optional updates appear in your notification inbox.",
  );
  const checkbox = input('[type="checkbox"]');
  await act(() => checkbox.click());
  expect(allowNavigation()).toBe(false);
  let finish!: (value: { error: string; status: number }) => void;
  vi.mocked(saveNotificationPreferences).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await click("Save preferences");
  await act(() => {
    host
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    host
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(saveNotificationPreferences).toHaveBeenCalledExactlyOnceWith({
    supportTicketReplies: true,
  });
  await act(() => finish({ error: "Please retry", status: 503 }));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(
    "Please retry",
  );
  expect(checkbox.checked).toBe(true);
  expect(allowNavigation()).toBe(false);
  vi.mocked(saveNotificationPreferences).mockResolvedValueOnce({
    data: { supportTicketReplies: true },
  });
  await click("Save preferences");
  expect(allowNavigation()).toBe(true);
  expect(button("Save preferences").disabled).toBe(true);
});

it("uses independent privacy mutations and confirms collection withdrawal without changing publication or scorecard access", async () => {
  const permissions = {
    data_collection: true,
    recruiter_discovery: false,
    recruiter_outreach: false,
    contact_sharing: false,
    scorecard_sharing: true,
    resume_sharing: false,
  };
  const state: CandidateConsentState = {
    candidateProfileId: "profile",
    policyVersion: "1",
    permissions,
    records: [],
  };
  vi.mocked(saveConsents).mockResolvedValueOnce({
    data: { ...state, permissions: { ...permissions, data_collection: false } },
  });
  await act(() =>
    root.render(
      <PrivacySettings
        initial={state}
        visibility={{
          visibility: "public",
          publicId: "845a9214-e2c4-4e3a-8c0b-ceb56f8382e9",
          consentedAt: "2026-12-01T00:00:00Z",
        }}
        scorecard={{ activeLink: null }}
      />,
    ),
  );
  await click("Revoke Data Collection & Evaluation");
  const dialog = host.querySelector("dialog")!;
  expect(dialog.textContent).toContain(
    "Existing assessment snapshots are retained.",
  );
  expect(saveConsents).not.toHaveBeenCalled();
  await click("Confirm", dialog);
  expect(saveConsents).toHaveBeenCalledExactlyOnceWith({
    consents: [{ purpose: "data_collection", granted: false }],
  });
  expect(button("Grant Data Collection & Evaluation")).toBeDefined();
  expect(button("Disable visibility")).toBeDefined();
  expect(button("Disable public sharing")).toBeDefined();
});

const account: PlatformAccount = {
  id: "linked",
  candidateProfileId: "profile",
  platform: "github",
  handle: "existing-handle",
  profileUrl: "https://github.com/existing-handle",
  collectionMethod: "auto_fetched",
  isVerified: true,
  verificationToken: null,
  verificationExpiresAt: null,
  verifiedAt: "2026-12-01T00:00:00Z",
  manualStats: null,
  lastSyncedAt: "2026-12-03T00:00:00Z",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

it("lists supported platforms, preserves real sync status, and reuses linking, verification and confirmed disconnect", async () => {
  await act(() => root.render(<ConnectedSettings initial={[account]} />));
  expect(host.querySelectorAll("li")).toHaveLength(9);
  expect(host.querySelectorAll("time")).toHaveLength(1);
  expect(host.querySelector("time")?.dateTime).toBe(account.lastSyncedAt);
  expect(
    host.querySelector('a[href="https://github.com/existing-handle"]'),
  ).not.toBeNull();
  await click("Reconnect GitHub");
  const handle = input('[name="handle"]');
  expect(handle.value).toBe(account.handle);
  await act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(handle, "new-handle");
    handle.dispatchEvent(new Event("input", { bubbles: true }));
  });
  vi.mocked(linkAccount).mockResolvedValueOnce({
    data: {
      ...account,
      handle: "new-handle",
      isVerified: false,
      lastSyncedAt: null,
    },
  });
  await click("Update link");
  expect(linkAccount).toHaveBeenCalledExactlyOnceWith({
    platform: "github",
    handle: "new-handle",
  });
  expect(host.querySelector("time")).toBeNull();
  vi.mocked(issueChallenge).mockResolvedValueOnce({
    data: {
      platform: "github",
      handle: "new-handle",
      verificationToken: "owner-challenge",
      instructions: "Add the token to your profile.",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  });
  await click("Get verification token");
  expect(issueChallenge).toHaveBeenCalledExactlyOnceWith("github");
  expect(host.textContent).toContain("owner-challenge");
  await click("Disconnect GitHub");
  expect(unlinkAccount).not.toHaveBeenCalled();
  vi.mocked(unlinkAccount).mockResolvedValueOnce({
    data: { platform: "github", deleted: true },
  });
  await click("Confirm", host.querySelector("dialog")!);
  expect(unlinkAccount).toHaveBeenCalledExactlyOnceWith("github");
  expect(button("Connect GitHub")).toBeDefined();
});

it("uses the shared theme preference and follows system appearance changes", async () => {
  class Scheme extends EventTarget {
    matches = true;
  }
  const scheme = new Scheme();
  vi.stubGlobal("matchMedia", () => scheme);
  await act(() =>
    root.render(
      <ThemeProvider>
        <AppearanceSettings />
      </ThemeProvider>,
    ),
  );
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  await act(() => input('[name="appearance-theme"]').click());
  expect(localStorage.getItem("devrank-theme")).toBe("light");
  expect(document.documentElement.classList.contains("light")).toBe(true);
  await act(() =>
    host
      .querySelectorAll<HTMLInputElement>('[name="appearance-theme"]')[2]
      .click(),
  );
  expect(localStorage.getItem("devrank-theme")).toBe("system");
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  await act(() => {
    scheme.matches = false;
    scheme.dispatchEvent(new Event("change"));
  });
  expect(document.documentElement.classList.contains("light")).toBe(true);
});

it.each([false, true])(
  "reports GitLab OAuth verification accurately when isVerified is %s",
  async (isVerified) => {
    const gitlab = {
      ...account,
      platform: "gitlab" as const,
      profileUrl: "https://gitlab.com/existing-handle",
      verifiedAt: null,
      isVerified: false,
      lastSyncedAt: null,
    };
    await act(() => root.render(<ConnectedSettings initial={[gitlab]} />));
    vi.mocked(linkAccount).mockResolvedValueOnce({
      data: {
        ...gitlab,
        isVerified,
        ownershipStatus: isVerified ? "verified" : "linked",
        verifiedAt: isVerified ? account.verifiedAt : null,
      },
    });
    const notices: { tone: string; message: string }[] = [];
    const listen = (event: Event) =>
      notices.push((event as CustomEvent).detail);
    window.addEventListener("devrank:toast", listen);
    try {
      await click("Check GitLab OAuth");
      expect(notices).toEqual([
        expect.objectContaining({
          tone: isVerified ? "success" : "warning",
          message: expect.stringContaining(
            isVerified
              ? "GitLab ownership verified"
              : "No matching verified GitLab identity found",
          ),
        }),
      ]);
      expect(host.textContent?.includes("Check GitLab OAuth")).toBe(
        !isVerified,
      );
    } finally {
      window.removeEventListener("devrank:toast", listen);
    }
  },
);
