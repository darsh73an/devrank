import { limits } from "../middleware/recruiterRateLimit";
import { randomUUID } from "node:crypto";
import { hasDirectOwnership } from "../services/platformOwnership";
import { Router } from "express";
import {
  ApiSuccessResponseSchema,
  ConfirmPlatformVerificationSchema,
  PlatformVerificationChallengeSchema,
  PlatformAccountSchema,
  PLATFORM_METADATA,
  PLATFORM_VERIFICATION_INSTRUCTIONS,
  type Platform,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { PlatformAccount, Prisma } from "../generated/prisma/client";
import {
  auditAccount,
  platformWriteError,
  requireAvailablePlatformHandle,
  serializePlatformAccount,
} from "../services/platformAccounts";
import { withCandidateProfile } from "../services/candidateProfiles";
import {
  createPlatformVerifier,
  createVerificationChallenge,
  supportsTokenVerification,
  type VerificationFetchers,
} from "../services/platformVerifier";

import {
  accountNotLinked,
  PlatformError,
  requireSupportedPlatform,
} from "../services/platformErrors";

import { stageNotification } from "../services/notifications";

const challengeResponse = ApiSuccessResponseSchema(
  PlatformVerificationChallengeSchema,
);
const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const listResponse = ApiSuccessResponseSchema(PlatformAccountSchema.array());

function ownershipUnavailable(platform: Platform) {
  return new PlatformError(
    "ownership_unavailable",
    platform === "gitlab"
      ? "Connect GitLab through OAuth and check the linked username. GitLab does not support profile challenges."
      : `${PLATFORM_METADATA[platform].displayName} has no supported ownership verification. You can link the profile and enter self-reported stats.`,
  );
}

function linkedAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  platform: Platform,
) {
  return tx.platformAccount
    .findFirst({
      where: { platform, candidateProfile: { userId } },
    })
    .then((account) => {
      if (!account) throw accountNotLinked(platform);
      return account;
    });
}

function sameAccount(previous: PlatformAccount, current: PlatformAccount) {
  return (
    previous.id === current.id &&
    previous.handle.toLowerCase() === current.handle.toLowerCase()
  );
}

function currentToken(account: PlatformAccount) {
  if (!account.verificationToken || !account.verificationExpiresAt) {
    throw new PlatformError(
      "challenge_required",
      "Get a verification token, add it to your public profile, and check the profile again.",
    );
  }
  if (account.verificationExpiresAt.getTime() <= Date.now()) {
    throw new PlatformError(
      "challenge_expired",
      "Your verification token expired. Renew the challenge, replace the old token on your public profile, and check again.",
    );
  }
  return account.verificationToken;
}

async function markVerified(
  tx: Prisma.TransactionClient,
  account: PlatformAccount,
  userId: string,
  providerId?: string,
) {
  await requireAvailablePlatformHandle(
    tx,
    account.candidateProfileId,
    account.platform,
    account.handle,
    providerId,
  );
  currentToken(account);
  const verifiedAt = new Date();
  const updated = await tx.platformAccount.update({
    where: { id: account.id },
    data: {
      isVerified: true,
      proofSource: "challenge",
      providerId: providerId ?? null,
      proofId: randomUUID(),
      proofExpiresAt: new Date(verifiedAt.getTime() + 90 * 86_400_000),
      ownershipEndedAt: null,
      verifiedAt,
      verificationToken: null,
      verificationExpiresAt: null,
    },
  });
  const audit = await auditAccount(
    tx,
    userId,
    updated,
    "candidate.platform_verified",
  );
  await stageNotification(tx, "platformVerified", audit.id, { userId });
  return serializePlatformAccount(updated);
}

export function createPlatformVerificationRouter(
  fetchers?: VerificationFetchers,
) {
  const router = Router();
  const verifier = createPlatformVerifier(fetchers);

  router.post(
    "/:platform/challenge",
    limits.challenge,
    async (req, res, next) => {
      try {
        const platform = requireSupportedPlatform(req.params.platform);
        const userId = req.authUser!.id;
        const result = await withCandidateProfile(userId, async (tx) => {
          const account = await linkedAccount(tx, userId, platform);
          if (hasDirectOwnership(account))
            throw new PlatformError(
              "already_verified",
              "This account is already linked and verified. Refresh to see its current status.",
            );
          if (!supportsTokenVerification(platform))
            throw ownershipUnavailable(platform);
          const challenge = createVerificationChallenge(
            platform,
            account.handle,
          );
          await tx.platformAccount.update({
            where: { id: account.id },
            data: {
              verificationToken: challenge.verificationToken,
              verificationExpiresAt: new Date(challenge.expiresAt),
            },
          });
          await auditAccount(
            tx,
            userId,
            account,
            "candidate.platform_verification_challenged",
          );
          return challengeResponse.parse({
            success: true,
            data: challenge,
            requestId: req.requestId,
          });
        });
        res.json(result);
      } catch (error) {
        next(platformWriteError(error));
      }
    },
  );

  router.post("/:platform/verify", limits.verify, async (req, res, next) => {
    try {
      const platform = requireSupportedPlatform(req.params.platform);
      const parsed = ConfirmPlatformVerificationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new PlatformError(
          "challenge_mismatch",
          "Use the current verification token issued by DevRank or renew the challenge and try again.",
        );
      }
      const input = parsed.data;
      const userId = req.authUser!.id;
      const account = await linkedAccount(prisma, userId, platform);
      if (hasDirectOwnership(account)) {
        res.json(
          accountResponse.parse({
            success: true,
            data: serializePlatformAccount(account),
            requestId: req.requestId,
          }),
        );
        return;
      }
      if (!supportsTokenVerification(platform)) {
        throw ownershipUnavailable(platform);
      }
      const token = currentToken(account);
      if (
        input.verificationToken !== undefined &&
        input.verificationToken !== token
      ) {
        throw new PlatformError(
          "challenge_mismatch",
          "This verification token is out of date. Renew the challenge, replace the token on your public profile, and check again.",
        );
      }
      const proof = await verifier.readTokenProof(
        platform,
        account.handle,
        token,
      );
      if (!proof) {
        throw new PlatformError(
          "token_not_found",
          `DevRank could not find the token on your public profile. ${PLATFORM_VERIFICATION_INSTRUCTIONS[platform]} Save your changes and check again.`,
        );
      }
      const result = await withCandidateProfile(userId, async (tx) => {
        const current = await linkedAccount(tx, userId, platform);
        const alreadyVerified = hasDirectOwnership(current);
        if (
          !sameAccount(account, current) ||
          (alreadyVerified
            ? account.verifiedAt?.getTime() !== current.verifiedAt?.getTime()
            : current.verificationToken !== token)
        ) {
          throw new PlatformError(
            "account_changed",
            "The linked account or challenge changed during the check. Refresh before trying again.",
          );
        }
        const data = alreadyVerified
          ? serializePlatformAccount(current)
          : await markVerified(tx, current, userId, proof.providerId);
        return accountResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        });
      });
      res.json(result);
    } catch (error) {
      next(platformWriteError(error));
    }
  });

  router.post("/github/cross-links", limits.verify, async (req, res, next) => {
    try {
      const userId = req.authUser!.id;
      const github = await linkedAccount(prisma, userId, "github");
      if (!hasDirectOwnership(github))
        throw new PlatformError(
          "github_verification_required",
          "Verify your GitHub account before checking links on your GitHub profile.",
        );
      const accounts = await prisma.platformAccount.findMany({
        where: {
          candidateProfileId: github.candidateProfileId,
          platform: { not: "github" },
        },
        orderBy: { platform: "asc" },
      });
      const targets = accounts.filter(
        (account) => !hasDirectOwnership(account),
      );
      const matches = targets.length
        ? await verifier.findCrossLinks(github.handle, targets)
        : [];
      const result = await withCandidateProfile(userId, async (tx) => {
        const source = await linkedAccount(tx, userId, "github");
        if (
          !hasDirectOwnership(source) ||
          !sameAccount(github, source) ||
          source.proofId !== github.proofId
        ) {
          throw new PlatformError(
            "account_changed",
            "Your verified GitHub account changed during the check. Refresh before trying again.",
          );
        }
        const data = [];
        for (const match of matches) {
          const current = await tx.platformAccount.findUnique({
            where: { id: match.id },
          });
          if (
            current &&
            !hasDirectOwnership(current) &&
            sameAccount(match, current) &&
            current.updatedAt.getTime() === match.updatedAt.getTime()
          ) {
            const referenced = await tx.platformAccount.update({
              where: { id: current.id },
              data: { crossReferencedAt: new Date() },
            });
            await auditAccount(
              tx,
              userId,
              current,
              "candidate.platform_cross_referenced",
            );
            data.push(serializePlatformAccount(referenced));
          }
        }
        return listResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        });
      });
      res.json(result);
    } catch (error) {
      next(platformWriteError(error));
    }
  });
  return router;
}
