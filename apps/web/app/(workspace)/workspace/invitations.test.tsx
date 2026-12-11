// @vitest-environment jsdom
import type { AuthMeResponse } from "@devrank/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAccount, getSessionToken } from "../../../lib/session";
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
  "withholds the form for ineligible accounts ($role, onboarded $onboardingComplete)",
  async (account) => {
    vi.mocked(getAccount).mockResolvedValue(account);
    await renderWorkspace();
    expect(container.querySelector("form")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  },
);

it("creates only on submit and lets the admin copy, reveal and dismiss the token", async () => {
  const token = "private-fixture-token";
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  request.mockResolvedValue(
    Response.json(
      {
        success: true,
        data: {
          id: "invite",
          invitedByUserId: admin.id,
          token,
          email: "recruiter@example.test",
          companyName: "Example Co",
          createdAt: "2026-12-11T12:00:00Z",
          acceptedAt: null,
          expiresAt: "2026-12-28T12:00:00Z",
        },
      },
      { status: 201 },
    ),
  );
  await renderWorkspace();
  expect(request).not.toHaveBeenCalled();
  const field = (name: string) =>
    container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  expect(field("expiresInDays").value).toBe("7");
  field("expiresInDays").value = "17";
  field("email").value = "Recruiter@example.test";
  field("companyName").value = " Example Co ";
  await act(() => container.querySelector("form")!.requestSubmit());
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0];
  expect(String(url)).toBe("http://api.example.test/api/v1/admin/invitations");
  expect(new Headers(init?.headers).get("Authorization")).toBe(
    "Bearer fixture-session",
  );
  expect(init).toMatchObject({ method: "POST", cache: "no-store" });
  expect(JSON.parse(String(init?.body))).toEqual({
    email: "recruiter@example.test",
    companyName: "Example Co",
    expiresInDays: 17,
  });
  expect(container.textContent).toContain("Invitation created");
  expect(container.innerHTML).not.toContain(token);
  expect(writeText).not.toHaveBeenCalled();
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
  await click("Dismiss");
  expect(container.innerHTML).not.toContain(token);
  expect(field("email").value).toBe("");
});
