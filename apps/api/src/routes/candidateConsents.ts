import { Router } from "express";
import {
  ApiSuccessResponseSchema,
  CandidateConsentStateSchema,
  UpdateCandidateConsentSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import {
  currentConsentsQuery,
  serializeConsentState,
  updateCandidateConsents,
} from "../services/candidateConsents";
import { withCandidateProfile } from "../services/candidateProfiles";

const consentResponse = ApiSuccessResponseSchema(CandidateConsentStateSchema);
export const candidateConsentsRouter = Router();

candidateConsentsRouter.get("/", async (req, res, next) => {
  try {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId: req.authUser!.id },
      select: { id: true, consents: currentConsentsQuery },
    });
    if (!profile) {
      throw Object.assign(new Error("Candidate profile not found"), {
        status: 404,
      });
    }
    res.set("Cache-Control", "no-store").json(
      consentResponse.parse({
        success: true,
        data: serializeConsentState(profile.id, profile.consents),
        requestId: req.requestId,
      }),
    );
  } catch (error) {
    next(error);
  }
});

candidateConsentsRouter.put("/", async (req, res, next) => {
  try {
    const { consents } = UpdateCandidateConsentSchema.parse(req.body);
    const response = await withCandidateProfile(
      req.authUser!.id,
      async (tx, profileId, userId) => {
        await updateCandidateConsents(tx, profileId, userId, consents);
        const records = await tx.candidateConsent.findMany({
          ...currentConsentsQuery,
          where: { candidateProfileId: profileId },
        });
        return consentResponse.parse({
          success: true,
          data: serializeConsentState(profileId, records),
          requestId: req.requestId,
        });
      },
    );
    res.set("Cache-Control", "no-store").json(response);
  } catch (error) {
    next(error);
  }
});
