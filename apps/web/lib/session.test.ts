import { auth } from "@clerk/nextjs/server";
import type { AuthMeResponse } from "@devrank/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, fetchMe } from "./api";
import { requireRole, getAccount, signInPath } from "./session";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("./auth-config", () => ({
  clerkConfigured: true,
  clerkRoutes: { signInUrl: "/sign-in" },
}));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  fetchMe: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));

const newAccount: AuthMeResponse = {
  id: "account",
  clerkUserId: "clerk-user",
  name: null,
  email: null,
  onboardingComplete: false,
  role: "candidate",
  candidateProfile: null,
  recruiterProfile: null,
};

const candidate: AuthMeResponse = {
  ...newAccount,
  onboardingComplete: true,
  candidateProfile: {
    id: "candidate-profile",
    targetRole: null,
    experienceLevel: null,
    collectionStatus: "pending",
  },
};

const recruiter: AuthMeResponse = {
  ...newAccount,
  role: "recruiter",
  onboardingComplete: true,
  recruiterProfile: { id: "recruiter-profile", companyName: null, title: null },
};

const admin: AuthMeResponse = {
  ...newAccount,
  role: "admin",
  onboardingComplete: true,
};

const session = {
  userId: "clerk-user",
  getToken: async () => "session-token",
  redirectToSignIn: () => {
    throw new Error("/sign-in");
  },
} as Awaited<ReturnType<typeof auth>>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue(session);
});

describe("workspace access", () => {
  it.each(["candidate", "recruiter"] as const)(
    "admits the API-verified %s role",
    async (role) => {
      const account = role === "candidate" ? candidate : recruiter;
      vi.mocked(fetchMe).mockResolvedValue(account);
      await expect(requireRole(role)).resolves.toBe(account);
      expect(fetchMe).toHaveBeenCalledWith("session-token");
    },
  );

  it.each([
    [candidate, "recruiter", "/candidate/onboarding"],
    [recruiter, "candidate", "/recruiter/dashboard"],
    [newAccount, "candidate", "/onboarding"],
    [newAccount, "recruiter", "/onboarding"],
    [admin, "candidate", "/workspace"],
    [admin, "recruiter", "/workspace"],
    [{ ...candidate, candidateProfile: null }, "candidate", "/workspace"],
  ] as const)(
    "redirects ineligible accounts from %j, %s to %s",
    async (account, role, destination) => {
      vi.mocked(fetchMe).mockResolvedValue(account);
      await expect(requireRole(role)).rejects.toThrow(destination);
    },
  );

  it("redirects anonymous users before calling the API", async () => {
    vi.mocked(auth).mockResolvedValue({
      ...session,
      userId: null,
    } as typeof session);
    await expect(requireRole("candidate")).rejects.toThrow("/sign-in");
    expect(fetchMe).not.toHaveBeenCalled();
  });

  it("returns an expired API session to sign-in", async () => {
    vi.mocked(fetchMe).mockRejectedValue(
      new ApiClientError(401, "Expired token"),
    );
    await expect(requireRole("candidate")).rejects.toThrow("/sign-in");
  });

  it("fails closed if the API cannot verify the account", async () => {
    vi.mocked(fetchMe).mockRejectedValue(new Error("API unavailable"));
    await expect(requireRole("candidate")).rejects.toThrow("API unavailable");
  });
});

it("keeps provider failures out of sign-in and recovers on the next request", async () => {
  vi.mocked(auth).mockRejectedValueOnce(new Error("secret provider detail"));
  await expect(requireRole("candidate")).rejects.toThrow(
    "Authentication is temporarily unavailable",
  );
  expect(fetchMe).not.toHaveBeenCalled();
  vi.mocked(fetchMe).mockResolvedValue(candidate);
  await expect(requireRole("candidate")).resolves.toBe(candidate);
});

it("preserves safe return destinations only for reauthentication", async () => {
  vi.mocked(fetchMe).mockRejectedValueOnce(new ApiClientError(401, "Expired"));
  await expect(getAccount("/contact/tickets")).rejects.toThrow(
    "/sign-in?redirect_url=%2Fcontact%2Ftickets",
  );
  expect(signInPath("//example.test")).toBe("/sign-in");
  const outage = new ApiClientError(
    503,
    "Try again",
    undefined,
    undefined,
    "synthetic-request",
  );
  vi.mocked(fetchMe).mockRejectedValueOnce(outage);
  await expect(getAccount("/contact/tickets")).rejects.toBe(outage);
});
