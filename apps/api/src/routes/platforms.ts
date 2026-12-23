import { limits } from "../middleware/recruiterRateLimit";
import { readWorkerCapabilities } from "../collection";
import { Router } from "express";
import {
  ApiSuccessResponseSchema,
  DeletePlatformAccountResponseSchema,
  LinkPlatformAccountSchema,
  ManualPlatformStatsSchema,
  type ManualPlatformStats,
  PlatformAccountSchema,
  PlatformCapabilitiesSchema,
  invalidPlatformHandleMessage,
} from "@devrank/contracts";
import { stageNotification } from "../services/notifications";
import { prisma } from "../db";
import {
  linkPlatformAccount,
  auditAccount,
  platformCollectionMethod,
  platformWriteError,
  serializePlatformAccount,
} from "../services/platformAccounts";
import {
  accountNotLinked,
  PlatformError,
  requireSupportedPlatform,
} from "../services/platformErrors";
import { invalidProfile } from "../services/platformNormalizer";
import { withCandidateProfile } from "../services/candidateProfiles";

import { createPlatformVerificationRouter } from "./platformVerification";
import type { VerificationFetchers } from "../services/platformVerifier";

const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const listResponse = ApiSuccessResponseSchema(PlatformAccountSchema.array());
const deleteResponse = ApiSuccessResponseSchema(
  DeletePlatformAccountResponseSchema,
);

function checkManualFields(platform: string, stats?: ManualPlatformStats) {
  if (
    platform !== "hackerrank" &&
    (stats?.sqlBadge || stats?.languageSkills || stats?.certifications)
  )
    throw Object.assign(
      new Error(
        "SQL badges, language skills and certifications are only available for HackerRank.",
      ),
      { status: 400 },
    );
}

function notFound(message: string) {
  return Object.assign(new Error(message), { status: 404 });
}

export function createPlatformRouter(fetchers?: VerificationFetchers) {
  const router = Router();

  router.get("/capabilities", async (req, res, next) => {
    try {
      res.json(
        ApiSuccessResponseSchema(PlatformCapabilitiesSchema).parse({
          success: true,
          data: await readWorkerCapabilities(),
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/", async (req, res, next) => {
    try {
      const profile = await prisma.candidateProfile.findUnique({
        where: { userId: req.authUser!.id },
        select: { platformAccounts: { orderBy: { platform: "asc" } } },
      });
      if (!profile) throw notFound("Candidate profile not found");
      res.json(
        listResponse.parse({
          success: true,
          data: profile.platformAccounts.map(serializePlatformAccount),
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.put("/", limits.platform, async (req, res, next) => {
    try {
      const platform = requireSupportedPlatform(req.body?.platform);
      const parsed = LinkPlatformAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        const invalidFields = parsed.error.issues.map(({ path }) => path[0]);
        if (invalidFields.includes("handle")) {
          throw new PlatformError(
            "invalid_handle",
            invalidPlatformHandleMessage(platform),
          );
        }
        if (invalidFields.includes("profileUrl"))
          throw invalidProfile(platform);
        throw parsed.error;
      }
      const input = parsed.data;
      checkManualFields(platform, input.manualStats);
      if ((platform === "github" || platform === "gitlab") && input.manualStats)
        throw Object.assign(
          new Error(
            platform === "gitlab"
              ? "GitLab metrics are collected through the GitLab API."
              : "GitHub metrics are collected through the GitHub API.",
          ),
          { status: 400 },
        );
      const authorizedLeetCode =
        platform === "leetcode" &&
        (await readWorkerCapabilities()).leetcode.automaticMetrics ===
          "authorized_transport";
      const response = await withCandidateProfile(
        req.authUser!.id,
        async (tx, profileId, userId) => {
          // A disconnect webhook can win the profile lock after authentication.
          // Never restore a proof from an older Clerk observation.
          const identity = req.authUser!;
          if (
            platform === "gitlab" &&
            identity.gitlab &&
            identity.clerkUpdatedAtMs !== undefined
          ) {
            const newer = await tx.clerkSyncState.findFirst({
              where: {
                subject: identity.clerkUserId,
                updatedAtMs: { gt: BigInt(identity.clerkUpdatedAtMs) },
              },
              select: { subject: true },
            });
            if (newer)
              throw new PlatformError(
                "account_changed",
                "GitLab identity changed. Refresh and check the account again.",
              );
          }
          const account = await linkPlatformAccount(
            tx,
            profileId,
            input,
            platform === "gitlab"
              ? req.authUser!.gitlab?.handle
              : req.authUser!.verifiedGithubHandle,
            platform === "gitlab"
              ? req.authUser!.gitlab?.providerId
              : req.authUser!.githubProviderId,
            authorizedLeetCode,
            platform === "gitlab"
              ? identity.gitlab?.externalAccountId
              : undefined,
          );
          if (input.platform === "github" && account.isVerified)
            await tx.candidateProfile.update({
              where: { id: profileId },
              data: { githubDisconnected: false },
            });
          await auditAccount(tx, userId, account, "candidate.platform_linked");
          return accountResponse.parse({
            success: true,
            data: serializePlatformAccount(account),
            requestId: req.requestId,
          });
        },
      );
      res.json(response);
    } catch (error) {
      next(platformWriteError(error));
    }
  });

  router.post("/:platform/manual", limits.platform, async (req, res, next) => {
    try {
      const platform = requireSupportedPlatform(req.params.platform);
      if (platform === "github" || platform === "gitlab")
        throw Object.assign(
          new Error(
            platform === "gitlab"
              ? "GitLab metrics are collected through the GitLab API."
              : "GitHub metrics are collected through the GitHub API.",
          ),
          { status: 400 },
        );
      const manualStats = ManualPlatformStatsSchema.parse(req.body);
      checkManualFields(platform, manualStats);
      const authorizedLeetCode =
        platform === "leetcode" &&
        (await readWorkerCapabilities()).leetcode.automaticMetrics ===
          "authorized_transport";
      const response = await withCandidateProfile(
        req.authUser!.id,
        async (tx, profileId, userId) => {
          const where = {
            candidateProfileId_platform: {
              candidateProfileId: profileId,
              platform,
            },
          };
          const account = await tx.platformAccount.findUnique({
            where,
            select: { id: true },
          });
          if (!account) throw accountNotLinked(platform);
          const updated = await tx.platformAccount.update({
            where,
            data: {
              manualStats,
              collectionMethod: platformCollectionMethod(
                platform,
                true,
                authorizedLeetCode,
              ),
            },
          });
          await auditAccount(
            tx,
            userId,
            updated,
            "candidate.platform_manual_stats_updated",
          );
          return accountResponse.parse({
            success: true,
            data: serializePlatformAccount(updated),
            requestId: req.requestId,
          });
        },
      );
      res.json(response);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:platform", async (req, res, next) => {
    try {
      const platform = requireSupportedPlatform(req.params.platform);
      await withCandidateProfile(
        req.authUser!.id,
        async (tx, profileId, userId) => {
          const where = {
            candidateProfileId_platform: {
              candidateProfileId: profileId,
              platform,
            },
          };
          const account = await tx.platformAccount.findUnique({
            where,
            select: { id: true, platform: true, isVerified: true },
          });
          if (!account) throw accountNotLinked(platform);
          if (platform === "github")
            await tx.candidateProfile.update({
              where: { id: profileId },
              data: { githubDisconnected: true },
            });
          await tx.platformAccount.delete({ where });
          const audit = await auditAccount(
            tx,
            userId,
            account,
            "candidate.platform_deleted",
          );
          if (account.isVerified)
            await stageNotification(
              tx,
              "platformVerificationRemoved",
              audit.id,
              { userId },
            );
        },
      );
      res.json(
        deleteResponse.parse({
          success: true,
          data: { deleted: true, platform },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.use(createPlatformVerificationRouter(fetchers));
  return router;
}
