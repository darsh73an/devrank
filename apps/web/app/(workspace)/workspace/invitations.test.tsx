// @vitest-environment jsdom
import type { AuthMeResponse } from "@devrank/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAccount, getSessionToken } from "../../../lib/session";
import { InvitationToken } from "./InvitationToken";
import WorkspacePage from "./page";

vi.mock("../../../components/nav/PublicNav", () => ({ PublicNav: () => null }));
vi.mock("../../../lib/session", async (original) => ({
  ...(await original<typeof import("../../../lib/session")>()),
  getAccount: vi.fn(),
  getSessionToken: vi.fn(),
}));

const admin: AuthMeResponse = {
  id: "fixture-admin",
  clerkUserId: "fixture-clerk-admin",
  role: "admin",
  onboardingComplete: true,
  candidateProfile: null,
  recruiterProfile: null,
  email: null,
  name: null,
};
const request = vi.fn<typeof fetch>();
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", request);
  vi.stubEnv("API_URL", "http://api.example.test");
  vi.mocked(getAccount).mockResolvedValue(admin);
  vi.mocked(getSessionToken).mockResolvedValue("fixture-session");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function renderWorkspace() {
  const page = await WorkspacePage();
  await act(() => root.render(page));
}

it.each([
  { ...admin, role: "candidate" as const },
  { ...admin, role: "recruiter" as const },
  { ...admin, onboardingComplete: false },
])(
  "withholds the application review link for ineligible accounts ($role, onboarded $onboardingComplete)",
  async (account) => {
    vi.mocked(getAccount).mockResolvedValue(account);
    await renderWorkspace();
    expect(
      container.querySelector('a[href="/workspace/applications"]'),
    ).toBeNull();
    expect(request).not.toHaveBeenCalled();
  },
);

it("masks the approved token and allows explicit copy and reveal", async () => {
  const token = "private-fixture-token";
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await act(() =>
    root.render(
      <InvitationToken
        invitation={{
          token,
          email: "fixture@example.test",
          expiresAt: "2026-12-28T00:00:00Z",
        }}
      />,
    ),
  );
  expect(container.innerHTML).not.toContain(token);
  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === label,
    )!;
    await act(() => button.click());
  };
  await click("Copy token");
  expect(writeText).toHaveBeenCalledWith(token);
  expect(container.textContent).toContain("Token copied.");
  await click("Reveal token");
  expect(container.querySelector("input")?.value).toBe(token);
});
