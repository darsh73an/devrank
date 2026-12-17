import { PlatformCapabilitiesSchema } from "@devrank/contracts";
import {
  ApiSuccessResponseSchema,
  CandidateConsentStateSchema,
  CandidateProfileSchema,
  CollectionRunSchema,
  CollectionStatusResponseSchema,
  DeletePlatformAccountResponseSchema,
  PlatformAccountSchema,
  PlatformVerificationChallengeSchema,
  ResumeStatusSchema,
  ResumeUploadSchema,
} from "@devrank/contracts";

export const candidatePath = "/api/v1/candidate";
export const profileResponse = ApiSuccessResponseSchema(CandidateProfileSchema);
export const accountsResponse = ApiSuccessResponseSchema(
  PlatformAccountSchema.array(),
);
export const consentResponse = ApiSuccessResponseSchema(
  CandidateConsentStateSchema,
);
export const resumeResponse = ApiSuccessResponseSchema(ResumeStatusSchema);
export const statusResponse = ApiSuccessResponseSchema(
  CollectionStatusResponseSchema,
);
export const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
export const challengeResponse = ApiSuccessResponseSchema(
  PlatformVerificationChallengeSchema,
);
export const unlinkResponse = ApiSuccessResponseSchema(
  DeletePlatformAccountResponseSchema,
);
export const collectResponse = ApiSuccessResponseSchema(CollectionRunSchema);
export const uploadResponse = ApiSuccessResponseSchema(ResumeUploadSchema);

export const capabilitiesResponse = ApiSuccessResponseSchema(
  PlatformCapabilitiesSchema,
);
