import { auth } from "@clerk/nextjs/server";
import type { AuthMeResponse } from "@devrank/contracts";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ApiClientError, fetchMe } from "./api";
import { clerkConfigured, clerkRoutes } from "./auth-config";

export type WorkspaceRole = "candidate" | "recruiter";

export function signInPath(returnTo?: string) {
  return returnTo
    ? clerkRoutes.signInUrl + "?redirect_url=" + encodeURIComponent(returnTo)
    : clerkRoutes.signInUrl;
}

export const getSessionToken = cache(
  async (returnTo?: "/become-a-recruiter" | "/contact/tickets") => {
    if (!clerkConfigured) redirect(signInPath(returnTo));
    const session = await auth();
    const token = session.userId && (await session.getToken());
    if (!token) {
      if (returnTo) redirect(signInPath(returnTo));
      return session.redirectToSignIn();
    }
    return token;
  },
);

export const getAccount = cache(async () => {
  const token = await getSessionToken();
  try {
    return await fetchMe(token);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401)
      redirect(clerkRoutes.signInUrl);
    throw error;
  }
});

export function workspacePath(account: AuthMeResponse) {
  if (!account.onboardingComplete) {
    return account.role === "candidate" ? "/onboarding" : "/workspace";
  }
  switch (account.role) {
    case "candidate":
      if (!account.candidateProfile) return "/workspace";
      return account.candidateProfile.targetRole &&
        account.candidateProfile.onboardingStep !== "profile"
        ? "/candidate/dashboard"
        : "/candidate/onboarding";
    case "recruiter":
      return account.recruiterProfile ? "/recruiter/dashboard" : "/workspace";
    case "admin":
      return "/workspace";
  }
}

export async function requireRole(role: WorkspaceRole) {
  const account = await getAccount();
  if (
    !account.onboardingComplete ||
    account.role !== role ||
    !account[role === "candidate" ? "candidateProfile" : "recruiterProfile"]
  ) {
    redirect(workspacePath(account));
  }
  return account;
}
