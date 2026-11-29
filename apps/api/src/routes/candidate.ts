import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  CandidateProfileSchema,
  CollectionRunSchema,
  CollectionStatusResponseSchema,
  DeleteCandidateProfileResponseSchema,
  UpdateCandidateProfileSchema,
  TriggerCollectionRunSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { CandidateProfile } from "../generated/prisma/client";
import {
  requireAuth,
  requireOnboardingComplete,
  requireRole,
} from "../middleware/auth";
import type { VerificationFetchers } from "../services/platformVerifier";
import { collectionService } from "../services/collection";
import { candidateConsentsRouter } from "./candidateConsents";
import { createPlatformRouter } from "./platforms";
import {
  candidateEvidence,
  candidateScorecardRouter,
  privateResponse,
} from "./assessmentReports";
import { candidateResumeRouter } from "./candidateResumes";

const deleteResponse = ApiSuccessResponseSchema(
  DeleteCandidateProfileResponseSchema,
);
const profileResponse = ApiSuccessResponseSchema(CandidateProfileSchema);
const collectResponse = ApiSuccessResponseSchema(CollectionRunSchema);
const statusResponse = ApiSuccessResponseSchema(CollectionStatusResponseSchema);
const profileNotFound = () =>
  Object.assign(new Error("Candidate profile not found"), { status: 404 });

export function createCandidateRouter(
  auth: RequestHandler = requireAuth,
  verificationFetchers?: VerificationFetchers,
  collection = collectionService,
) {
  const router = Router();
  const guards = [auth, requireOnboardingComplete, requireRole("candidate")];

  router.post("/collect", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const input = TriggerCollectionRunSchema.parse(req.body ?? {});
      const data = await collection.trigger(req.authUser!.id, input);
      res.status(202).json(
        collectResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/status", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const data = await collection.status(req.authUser!.id);
      res.json(
        statusResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/profile", ...guards, async (req, res, next) => {
    try {
      const profile = await prisma.candidateProfile.findUnique({
        where: { userId: req.authUser!.id },
      });
      if (!profile) throw profileNotFound();
      res.json(
        profileResponse.parse({
          success: true,
          data: serializeProfile(profile),
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.put("/profile", ...guards, async (req, res, next) => {
    try {
      const input = UpdateCandidateProfileSchema.parse(req.body);
      const userId = req.authUser!.id;
      const response = await prisma.$transaction(async (tx) => {
        const profile = await tx.candidateProfile
          .update({
            where: { userId },
            data: input,
          })
          .catch((error: { code?: string }) => {
            if (error.code === "P2025") throw profileNotFound();
            throw error;
          });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: "candidate.profile_updated",
            entityType: "CandidateProfile",
            entityId: profile.id,
            metadata: { fields: Object.keys(input) },
          },
        });
        return profileResponse.parse({
          success: true,
          data: serializeProfile(profile),
          requestId: req.requestId,
        });
      });
      res.json(response);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/profile", ...guards, async (req, res, next) => {
    try {
      const userId = req.authUser!.id;
      const id = await prisma.$transaction(async (tx) => {
        const profile = await tx.candidateProfile
          .delete({
            where: { userId },
            select: { id: true },
          })
          .catch((error: { code?: string }) => {
            if (error.code === "P2025") throw profileNotFound();
            throw error;
          });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: "candidate.profile_deleted",
            entityType: "CandidateProfile",
            entityId: profile.id,
          },
        });
        return profile.id;
      });
      res.json(
        deleteResponse.parse({
          success: true,
          data: { deleted: true, id },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.use("/consents", ...guards, candidateConsentsRouter);
  router.get("/evidence", privateResponse, ...guards, candidateEvidence);
  router.use(
    "/scorecard",
    privateResponse,
    ...guards,
    candidateScorecardRouter,
  );
  router.use("/resume", privateResponse, ...guards, candidateResumeRouter);
  router.use(
    "/platforms",
    ...guards,
    createPlatformRouter(verificationFetchers),
  );

  return router;
}

function serializeProfile(profile: CandidateProfile) {
  return {
    ...profile,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export const candidateRouter = createCandidateRouter();
