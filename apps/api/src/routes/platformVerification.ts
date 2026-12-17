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

function crossLinkRequired(platform: Platform) {
  return new PlatformError(
    "cross_link_required",
    `${PLATFORM_METADATA[platform].displayName} uses GitHub profile links for verification. Verify GitHub, add your public profile URL to your GitHub profile or profile README, then choose Check GitHub profile links. You can enter self-reported stats in the meantime.`,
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
  action: string,
) {
  await requireAvailablePlatformHandle(
    tx,
    account.candidateProfileId,
    account.platform,
    account.handle,
  );
  const updated = await tx.platformAccount.update({
    where: { id: account.id },
    data: {
      isVerified: true,
      proofSource: "challenge",
      providerId: null,
      verifiedAt: new Date(),
      verificationToken: null,
      verificationExpiresAt: null,
    },
  });
  const audit = await auditAccount(tx, userId, updated, action);
  await stageNotification(tx, "platformVerified", audit.id, { userId });
  return serializePlatformAccount(updated);
}

export function createPlatformVerificationRouter(
  fetchers?: VerificationFetchers,
) {
  const router = Router();
  const verifier = createPlatformVerifier(fetchers);

  router.post("/:platform/challenge", async (req, res, next) => {
    try {
      const platform = requireSupportedPlatform(req.params.platform);
      const userId = req.authUser!.id;
      const result = await withCandidateProfile(userId, async (tx) => {
        const account = await linkedAccount(tx, userId, platform);
        await requireAvailablePlatformHandle(
          tx,
          account.candidateProfileId,
          platform,
          account.handle,
        );
        if (account.isVerified)
          throw new PlatformError(
            "already_verified",
            "This account is already linked and verified. Refresh to see its current status.",
          );
        if (!supportsTokenVerification(platform)) {
          throw crossLinkRequired(platform);
        }
        const challenge = createVerificationChallenge(platform, account.handle);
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
  });

  router.post("/:platform/verify", async (req, res, next) => {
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
      await requireAvailablePlatformHandle(
        prisma,
        account.candidateProfileId,
        platform,
        account.handle,
      );
      if (account.isVerified) {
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
        throw crossLinkRequired(platform);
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
      if (!(await verifier.hasToken(platform, account.handle, token))) {
        throw new PlatformError(
          "token_not_found",
          `DevRank could not find the token on your public profile. ${PLATFORM_VERIFICATION_INSTRUCTIONS[platform]} Save your changes and check again.`,
        );
      }
      const result = await withCandidateProfile(userId, async (tx) => {
        const current = await linkedAccount(tx, userId, platform);
        if (
          !sameAccount(account, current) ||
          (!current.isVerified && current.verificationToken !== token)
        ) {
          throw new PlatformError(
            "account_changed",
            "The linked account or challenge changed during the check. Refresh before trying again.",
          );
        }
        if (!current.isVerified) currentToken(current);
        const data = current.isVerified
          ? serializePlatformAccount(current)
          : await markVerified(
              tx,
              current,
              userId,
              "candidate.platform_verified",
            );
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

  router.post("/github/cross-links", async (req, res, next) => {
    try {
      const userId = req.authUser!.id;
      const github = await linkedAccount(prisma, userId, "github");
      if (!github.isVerified)
        throw new PlatformError(
          "github_verification_required",
          "Verify your GitHub account before checking links on your GitHub profile.",
        );
      const accounts = await prisma.platformAccount.findMany({
        where: {
          candidateProfileId: github.candidateProfileId,
          isVerified: false,
          platform: { not: "github" },
        },
        orderBy: { platform: "asc" },
      });
      const matches = accounts.length
        ? await verifier.findCrossLinks(github.handle, accounts)
        : [];
      const result = await withCandidateProfile(userId, async (tx) => {
        const source = await linkedAccount(tx, userId, "github");
        if (
          !source.isVerified ||
          !sameAccount(github, source) ||
          source.verifiedAt?.getTime() !== github.verifiedAt?.getTime()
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
          if (current && !current.isVerified && sameAccount(match, current)) {
            data.push(
              await markVerified(
                tx,
                current,
                userId,
                "candidate.platform_cross_link_verified",
              ),
            );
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
