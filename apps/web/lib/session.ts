import { randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import type { AuthMeResponse } from "@devrank/contracts";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ApiClientError, fetchMe } from "./api";
import { clerkConfigured, clerkRoutes } from "./auth-config";

export type WorkspaceRole = "candidate" | "recruiter";

export function signInPath(returnTo?: string) {
  return returnTo &&
    returnTo.startsWith("/") &&
    !returnTo.startsWith("//") &&
    !returnTo.includes("\\")
    ? clerkRoutes.signInUrl + "?redirect_url=" + encodeURIComponent(returnTo)
    : clerkRoutes.signInUrl;
}

export const getSessionToken = cache(async (returnTo?: string) => {
  if (!clerkConfigured) redirect(signInPath(returnTo));
  let session: Awaited<ReturnType<typeof auth>>;
  let token: string | null;
  try {
    session = await auth();
    token = session.userId ? await session.getToken() : null;
  } catch {
    throw new ApiClientError(
      503,
      "Authentication is temporarily unavailable. Try again shortly.",
      undefined,
      undefined,
      randomUUID(),
    );
  }
  if (!token) {
    if (returnTo) redirect(signInPath(returnTo));
    return session.redirectToSignIn();
  }
  return token;
});

export const getAccount = cache(async (returnTo?: string) => {
  const token = await getSessionToken(returnTo);
  try {
    return await fetchMe(token);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401)
      redirect(signInPath(returnTo));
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
