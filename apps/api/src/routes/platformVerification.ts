import { Router } from "express";
import {
  ApiSuccessResponseSchema,
  ConfirmPlatformVerificationSchema,
  PlatformVerificationChallengeSchema,
  PlatformAccountSchema,
  PlatformSchema,
  type Platform,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { PlatformAccount, Prisma } from "../generated/prisma/client";
import {
  auditAccount,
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

const challengeResponse = ApiSuccessResponseSchema(
  PlatformVerificationChallengeSchema,
);
const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const listResponse = ApiSuccessResponseSchema(PlatformAccountSchema.array());

function verificationError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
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
      if (!account) throw verificationError(404, "Platform account not found");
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
  if (
    !account.verificationToken ||
    !account.verificationExpiresAt ||
    account.verificationExpiresAt.getTime() <= Date.now()
  ) {
    throw verificationError(
      400,
      "A current verification challenge is required",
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
      verifiedAt: new Date(),
      verificationToken: null,
      verificationExpiresAt: null,
    },
  });
  await auditAccount(tx, userId, updated, action);
  return serializePlatformAccount(updated);
}

export function createPlatformVerificationRouter(
  fetchers?: VerificationFetchers,
) {
  const router = Router();
  const verifier = createPlatformVerifier(fetchers);

  router.post("/:platform/challenge", async (req, res, next) => {
    try {
      const platform = PlatformSchema.parse(req.params.platform);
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
          throw verificationError(409, "Platform account is already verified");
        if (!supportsTokenVerification(platform)) {
          throw verificationError(
            400,
            "This platform uses GitHub cross-link verification",
          );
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
      next(error);
    }
  });

  router.post("/:platform/verify", async (req, res, next) => {
    try {
      const platform = PlatformSchema.parse(req.params.platform);
      const input = ConfirmPlatformVerificationSchema.parse(req.body);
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
        throw verificationError(
          400,
          "This platform uses GitHub cross-link verification",
        );
      }
      const token = currentToken(account);
      if (
        input.verificationToken !== undefined &&
        input.verificationToken !== token
      ) {
        throw verificationError(400, "Verification token does not match");
      }
      if (!(await verifier.hasToken(platform, account.handle, token))) {
        throw verificationError(
          400,
          "Verification token was not found in the public profile",
        );
      }
      const result = await withCandidateProfile(userId, async (tx) => {
        const current = await linkedAccount(tx, userId, platform);
        if (
          !sameAccount(account, current) ||
          (!current.isVerified && current.verificationToken !== token)
        ) {
          throw verificationError(
            409,
            "Platform account or verification challenge changed",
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
      next(error);
    }
  });

  router.post("/github/cross-links", async (req, res, next) => {
    try {
      const userId = req.authUser!.id;
      const github = await linkedAccount(prisma, userId, "github");
      if (!github.isVerified)
        throw verificationError(403, "Verify your GitHub account first");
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
          throw verificationError(409, "Verified GitHub account changed");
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
      next(error);
    }
  });
  return router;
}
