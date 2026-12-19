import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ApplicationPage from "./page";

const { auth, request } = vi.hoisted(() => ({
  auth: vi.fn(),
  request: vi.fn<typeof fetch>(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("../../../lib/auth-config", () => ({
  clerkConfigured: true,
  clerkRoutes: { signInUrl: "/sign-in" },
}));
vi.mock("../../../components/nav/PublicNav", () => ({ PublicNav: () => null }));
vi.mock("./ApplicationForm", () => ({
  ApplicationForm: () => "Application form",
}));
vi.mock("./AcceptForm", () => ({
  AcceptForm: () => "Accept invitation",
  CancelApplication: () => "Cancel application",
}));
vi.mock("next/navigation", () => ({
  redirect(path: string) {
    throw new Error(path);
  },
}));

const candidate = {
  id: "candidate",
  clerkUserId: "fixture",
  role: "candidate",
  onboardingComplete: true,
  candidateProfile: null,
  recruiterProfile: null,
  email: "candidate@example.test",
  name: null,
};
const pending = {
  id: "application",
  status: "Pending",
  fullName: "Fixture Applicant",
  companyName: "Fixture Company",
  email: candidate.email,
  createdAt: "2026-12-12T00:00:00Z",
  reviewedAt: null,
};
const success = (data: unknown) => Response.json({ success: true, data });
const render = async () => renderToStaticMarkup(await ApplicationPage());
const signIn = "/sign-in?redirect_url=%2Fbecome-a-recruiter";

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({
    userId: "fixture",
    getToken: async () => "fixture-token",
  });
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());

it("redirects a signed-out visitor before either API request", async () => {
  auth.mockResolvedValue({ userId: null });
  await expect(render()).rejects.toThrow(signIn);
  expect(request).not.toHaveBeenCalled();
});

it("loads the candidate's own application using the session bearer", async () => {
  request
    .mockResolvedValueOnce(success(candidate))
    .mockResolvedValueOnce(success(null));
  expect(await render()).toContain("Application form");
  expect(
    request.mock.calls.map(([url]) => new URL(String(url)).pathname),
  ).toEqual(["/api/v1/auth/me", "/api/v1/recruiter-applications/me"]);
  for (const [, init] of request.mock.calls)
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer fixture-token",
    );
});

it("shows an existing applicant their pending status", async () => {
  request
    .mockResolvedValueOnce(success(candidate))
    .mockResolvedValueOnce(success(pending));
  const page = await render();
  expect(page).toContain("Application received");
  expect(page).not.toContain("Application form");
});

it("sends admins to their workspace before the application lookup", async () => {
  request.mockResolvedValueOnce(success({ ...candidate, role: "admin" }));
  await expect(render()).rejects.toThrow("/workspace");
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows approved recruiters their status and workspace link", async () => {
  request
    .mockResolvedValueOnce(success({ ...candidate, role: "recruiter" }))
    .mockResolvedValueOnce(success({ ...pending, status: "Approved" }));
  const page = await render();
  expect(page).toContain("Application approved");
  expect(page).toContain('href="/recruiter/dashboard"');
});

it.each(["account", "application"])(
  "preserves the return URL for an expired session during %s lookup",
  async (lookup) => {
    if (lookup === "application")
      request.mockResolvedValueOnce(success(candidate));
    request.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(render()).rejects.toThrow(signIn);
  },
);

it.each(["offline", "internal error", "forbidden"])(
  "renders a sanitized alert for %s",
  async (failure) => {
    if (failure === "offline")
      request.mockRejectedValueOnce(new Error("private host"));
    else
      request.mockResolvedValueOnce(success(candidate)).mockResolvedValueOnce(
        Response.json(
          {
            success: false,
            error: {
              code: failure === "forbidden" ? "FORBIDDEN" : "INTERNAL_ERROR",
              message: "private detail",
            },
          },
          { status: failure === "forbidden" ? 403 : 500 },
        ),
      );
    const page = await render();
    expect(page).toContain('role="alert"');
    expect(page).toContain(
      failure === "forbidden" ? "does not have access" : "Refresh this page",
    );
    expect(page).not.toContain("private");
    expect(page).not.toContain("Application form");
  },
);

it.each(["expired", "revoked"])(
  "explains recovery for an %s invitation",
  async (invitationState) => {
    request
      .mockResolvedValueOnce(success(candidate))
      .mockResolvedValueOnce(
        success({ ...pending, status: "Approved", invitationState }),
      );
    const page = await render();
    expect(page).toContain("Invitation " + invitationState);
    expect(page).toContain("Cancel application");
    expect(page).not.toContain("Accept invitation");
  },
);
