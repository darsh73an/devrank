import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, NonEmptyStringSchema } from "./common";

/**
 * Current policy version recorded on candidate consent grants/withdrawals.
 */
export const CONSENT_POLICY_VERSION = "1.0.0";

/**
 * Independent candidate consent purposes aligned with Prisma `ConsentPurpose`.
 */
export const ConsentPurposeSchema = z.enum([
  "data_collection",
  "recruiter_discovery",
  "recruiter_outreach",
  "contact_sharing",
  "scorecard_sharing",
  "resume_sharing",
]);
export type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export interface ConsentPurposeMetadata {
  purpose: ConsentPurpose;
  label: string;
  description: string;
  requiredForEvaluation: boolean;
}

export const CONSENT_PURPOSE_METADATA: Record<
  ConsentPurpose,
  ConsentPurposeMetadata
> = {
  data_collection: {
    purpose: "data_collection",
    label: "Data Collection & Evaluation",
    description:
      "Allows DevRank to collect public coding profile metrics, analyze repositories, and compute your developer assessment.",
    requiredForEvaluation: true,
  },
  recruiter_discovery: {
    purpose: "recruiter_discovery",
    label: "Recruiter Discovery",
    description:
      "Allows verified recruiters to discover your anonymized or public assessment profile in talent search results.",
    requiredForEvaluation: false,
  },
  recruiter_outreach: {
    purpose: "recruiter_outreach",
    label: "Recruiter Outreach",
    description:
      "Allows eligible recruiters to move your application to interview or offer in a named review.",
    requiredForEvaluation: false,
  },
  contact_sharing: {
    purpose: "contact_sharing",
    label: "Contact Info Sharing",
    description:
      "Allows recruiters viewing your profile to access your direct contact email.",
    requiredForEvaluation: false,
  },
  scorecard_sharing: {
    purpose: "scorecard_sharing",
    label: "Public Scorecard Sharing",
    description:
      "Allows anyone with your active scorecard link to see the published assessment summary.",
    requiredForEvaluation: false,
  },
  resume_sharing: {
    purpose: "resume_sharing",
    label: "Recruiter Resume Access",
    description:
      "Allows eligible recruiters to download your resume from an open, named job pipeline. Recruiter discovery must also be granted.",
    requiredForEvaluation: false,
  },
};

/**
 * Consent record DTO aligned with Prisma `CandidateConsent`.
 */
export const CandidateConsentRecordSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  purpose: ConsentPurposeSchema,
  granted: z.boolean(),
  policyVersion: NonEmptyStringSchema,
  grantedAt: IsoDateTimeSchema.nullable(),
  withdrawnAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type CandidateConsentRecord = z.infer<
  typeof CandidateConsentRecordSchema
>;

/**
 * Summary boolean map across independent consent purposes.
 */
export const ConsentPermissionsMapSchema = z.object({
  data_collection: z.boolean(),
  recruiter_discovery: z.boolean(),
  recruiter_outreach: z.boolean(),
  contact_sharing: z.boolean(),
  scorecard_sharing: z.boolean(),
  resume_sharing: z.boolean(),
});
export type ConsentPermissionsMap = z.infer<typeof ConsentPermissionsMapSchema>;

/**
 * Single consent toggle item for updating candidate permissions.
 */
export const UpdateConsentPreferenceItemSchema = z.object({
  purpose: ConsentPurposeSchema,
  granted: z.boolean(),
  policyVersion: NonEmptyStringSchema.max(64).optional(),
});
export type UpdateConsentPreferenceItem = z.infer<
  typeof UpdateConsentPreferenceItemSchema
>;

/**
 * Request payload to update one or more independent candidate consent permissions.
 */
export const UpdateCandidateConsentSchema = z.object({
  consents: z
    .array(UpdateConsentPreferenceItemSchema)
    .min(1)
    .max(ConsentPurposeSchema.options.length)
    .refine(
      (items) =>
        new Set(items.map((item) => item.purpose)).size === items.length,
      {
        message:
          "Duplicate consent purposes are not allowed in a single update",
      },
    ),
});
export type UpdateCandidateConsent = z.infer<
  typeof UpdateCandidateConsentSchema
>;

/**
 * Complete candidate consent state response returned by GET/PUT consent endpoints.
 */
export const CandidateConsentStateSchema = z.object({
  candidateProfileId: IdSchema,
  policyVersion: NonEmptyStringSchema,
  permissions: ConsentPermissionsMapSchema,
  records: z.array(CandidateConsentRecordSchema),
});
export type CandidateConsentState = z.infer<typeof CandidateConsentStateSchema>;
