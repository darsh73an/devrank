import { Router } from "express";
import {
  ApiSuccessResponseSchema,
  DeletePlatformAccountResponseSchema,
  LinkPlatformAccountSchema,
  ManualPlatformStatsSchema,
  PlatformAccountSchema,
  PlatformSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import {
  linkPlatformAccount,
  auditAccount,
  platformCollectionMethod,
  serializePlatformAccount,
} from "../services/platformAccounts";
import { withCandidateProfile } from "../services/candidateProfiles";

import { createPlatformVerificationRouter } from "./platformVerification";
import type { VerificationFetchers } from "../services/platformVerifier";

const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const listResponse = ApiSuccessResponseSchema(PlatformAccountSchema.array());
const deleteResponse = ApiSuccessResponseSchema(
  DeletePlatformAccountResponseSchema,
);

function notFound(message: string) {
  return Object.assign(new Error(message), { status: 404 });
}

export function createPlatformRouter(fetchers?: VerificationFetchers) {
  const router = Router();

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

  router.put("/", async (req, res, next) => {
    try {
      const input = LinkPlatformAccountSchema.parse(req.body);
      const response = await withCandidateProfile(
        req.authUser!.id,
        async (tx, profileId, userId) => {
          const account = await linkPlatformAccount(
            tx,
            profileId,
            input,
            req.authUser!.verifiedGithubHandle,
          );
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
      next(error);
    }
  });

  router.post("/:platform/manual", async (req, res, next) => {
    try {
      const platform = PlatformSchema.parse(req.params.platform);
      const manualStats = ManualPlatformStatsSchema.parse(req.body);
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
          if (!account) throw notFound("Platform account not found");
          const updated = await tx.platformAccount.update({
            where,
            data: {
              manualStats,
              collectionMethod: platformCollectionMethod(platform, true),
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
      const platform = PlatformSchema.parse(req.params.platform);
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
            select: { id: true, platform: true },
          });
          if (!account) throw notFound("Platform account not found");
          await tx.platformAccount.delete({ where });
          await auditAccount(tx, userId, account, "candidate.platform_deleted");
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
