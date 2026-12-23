import { cancelApplications } from "../services/recruiterInvitations";
import { deletionKey } from "../services/accountDeletion";
import { createClerkClient, verifyToken } from "@clerk/backend";
import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../generated/prisma/client";
import { prisma } from "../db";
import type { AuthenticatedUser } from "./requestId";

export type ClerkIdentity = {
  userId: string;
  email: string | null;
  name: string | null;
  imageUrl?: string;
  verifiedGithubHandle?: string;
  githubProviderId?: string;
  gitlab?: AuthenticatedUser["gitlab"];
  updatedAtMs?: number;
};
export type AuthDependencies = {
  resolveToken: (token: string) => Promise<ClerkIdentity>;
  syncUser?: (identity: ClerkIdentity) => Promise<AuthenticatedUser>;
};

async function resolveClerkToken(token: string): Promise<ClerkIdentity> {
  const authorizedParties = process.env.CLERK_AUTHORIZED_PARTIES?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const claims = await verifyToken(token, {
    secretKey: process.env.CLERK_SECRET_KEY,
    jwtKey: process.env.CLERK_JWT_KEY,
    authorizedParties: authorizedParties?.length
      ? authorizedParties
      : undefined,
  });
  const userId = String(claims.sub ?? "");
  if (!userId || typeof claims.sid !== "string" || claims.sts === "pending")
    throw Object.assign(new Error("Invalid bearer token"), { status: 401 });
  const user = await createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  })
    .users.getUser(userId)
    .catch((error: unknown) => {
      const missing =
        error &&
        typeof error === "object" &&
        "status" in error &&
        error.status === 404;
      throw Object.assign(
        new Error(
          missing
            ? "Invalid bearer token"
            : "Authentication service unavailable",
        ),
        { status: missing ? 401 : 503 },
      );
    });
  const primary =
    user.emailAddresses.find(
      (email) =>
        email.id === user.primaryEmailAddressId &&
        email.verification?.status === "verified",
    )?.emailAddress ?? null;
  const github = user.externalAccounts.find(
    (account) =>
      ["github", "oauth_github"].includes(account.provider.toLowerCase()) &&
      account.verification?.status === "verified",
  );
  const gitlab = user.externalAccounts.find(
    (account) =>
      ["gitlab", "oauth_gitlab"].includes(account.provider.toLowerCase()) &&
      account.verification?.status === "verified",
  );
  const username = github?.username;
  return {
    userId,
    ...(gitlab?.username &&
    gitlab.id &&
    typeof gitlab.providerUserId === "string" &&
    /^[1-9]\d*$/.test(gitlab.providerUserId)
      ? {
          gitlab: {
            handle: gitlab.username,
            providerId: gitlab.providerUserId,
            externalAccountId: gitlab.id,
          },
        }
      : {}),
    updatedAtMs: user.updatedAt,
    email: primary,
    name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    imageUrl: user.imageUrl,
    ...(username && github?.providerUserId
      ? {
          verifiedGithubHandle: username,
          githubProviderId: github.providerUserId,
        }
      : {}),
  };
}

async function syncIdentity(
  identity: ClerkIdentity,
): Promise<AuthenticatedUser> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity.userId}, 0))`;
    const tombstone = await tx.clerkSyncState.findFirst({
      where: {
        subject: { in: [identity.userId, deletionKey(identity.userId)] },
      },
      orderBy: { deleted: "desc" },
    });
    if (tombstone?.deleted)
      throw Object.assign(new Error("Account deleted"), { status: 401 });
    const email = identity.email?.toLowerCase() ?? null;
    const include = { candidateProfile: true, recruiterProfile: true };
    let user = await tx.user.findUnique({
      where: { clerkUserId: identity.userId },
      include,
    });
    if (!user) {
      const current = await tx.user.upsert({
        where: { clerkUserId: identity.userId },
        create: { clerkUserId: identity.userId, email, name: identity.name },
        update: { email, name: identity.name },
      });
      user = await tx.user.findUniqueOrThrow({
        where: { id: current.id },
        include,
      });
    } else if (
      (!tombstone ||
        (identity.updatedAtMs !== undefined &&
          BigInt(identity.updatedAtMs) > tombstone.updatedAtMs)) &&
      (user.email !== email || user.name !== identity.name)
    ) {
      const previousEmail = user.email;
      user = await tx.user.update({
        where: { id: user.id },
        data: { email, name: identity.name },
        include,
      });
      if (user.role === "candidate" && previousEmail !== user.email)
        await cancelApplications(tx, user.id);
    }
    return {
      clerkUpdatedAtMs: identity.updatedAtMs,
      gitlab: identity.gitlab,
      githubProviderId: identity.githubProviderId,
      id: user.id,
      clerkUserId: user.clerkUserId,
      email: user.email,
      name: user.name,
      ...(identity.imageUrl ? { imageUrl: identity.imageUrl } : {}),
      role: user.role,
      onboardingComplete:
        user.role === "candidate"
          ? Boolean(user.candidateProfile)
          : user.role === "recruiter"
            ? Boolean(user.recruiterProfile)
            : true,
      ...(identity.verifiedGithubHandle
        ? { verifiedGithubHandle: identity.verifiedGithubHandle }
        : {}),
    };
  });
}

export function createRequireAuth(
  deps: AuthDependencies = { resolveToken: resolveClerkToken },
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    let identity: ClerkIdentity;
    try {
      const match = req.header("authorization")?.match(/^Bearer\s+(.+)$/i);
      if (!match)
        throw Object.assign(new Error("Bearer token required"), {
          status: 401,
        });
      identity = await deps.resolveToken(match[1]);
    } catch (error) {
      const reason =
        error && typeof error === "object" && "reason" in error
          ? error.reason
          : undefined;
      const status =
        error && typeof error === "object" && "status" in error
          ? error.status
          : undefined;
      const invalid =
        status === 401 ||
        status === 404 ||
        (typeof reason === "string" &&
          [
            "token-expired",
            "token-invalid",
            "token-invalid-algorithm",
            "token-invalid-authorized-parties",
            "token-invalid-signature",
            "token-not-active-yet",
            "token-iat-in-the-future",
          ].includes(reason));
      if (!invalid)
        return next(
          Object.assign(
            new Error(
              "Authentication is temporarily unavailable. Try again shortly.",
            ),
            { status: 503 },
          ),
        );
      return next(
        Object.assign(new Error("Invalid or expired bearer token"), {
          status: 401,
        }),
      );
    }
    try {
      req.authUser = await (deps.syncUser ?? syncIdentity)(identity);
      next();
    } catch (error) {
      next(error);
    }
  };
}
export const requireAuth = createRequireAuth();
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) =>
    req.authUser && roles.includes(req.authUser.role)
      ? next()
      : next(
          Object.assign(
            new Error(
              req.authUser ? "Insufficient role" : "Authentication required",
            ),
            { status: req.authUser ? 403 : 401 },
          ),
        );
}
export function requireOnboardingComplete(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  return req.authUser?.onboardingComplete
    ? next()
    : next(
        Object.assign(new Error("Complete onboarding first"), {
          status: req.authUser ? 403 : 401,
        }),
      );
}
