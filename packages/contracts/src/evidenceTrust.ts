import { z } from "zod";
import { PlatformSchema } from "./roles";

export const EvidenceProvenanceSchema = z.enum(["fetched", "self_reported"]);
export type EvidenceProvenance = z.infer<typeof EvidenceProvenanceSchema>;

const thresholdDays = z.number().int().positive();
export const EvidenceStaleWarningSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("platform"),
    platform: PlatformSchema,
    thresholdDays,
  }),
  z.object({ kind: z.literal("repository"), thresholdDays }),
  z.object({ kind: z.literal("deployment"), thresholdDays }),
]);
export type EvidenceStaleWarning = z.infer<typeof EvidenceStaleWarningSchema>;

export const EvidenceTrustSchema = z.object({
  provenance: EvidenceProvenanceSchema.nullable(),
  freshness: z.enum(["fresh", "stale"]).nullable(),
  staleWarning: EvidenceStaleWarningSchema.optional(),
});
export type EvidenceTrust = z.infer<typeof EvidenceTrustSchema>;

export const AssessmentFreshnessSchema = z.enum(["fresh", "stale", "unknown"]);
export const AssessmentEvidenceTrustSchema = z.object({
  freshness: AssessmentFreshnessSchema.optional(),
  provenance: z.array(EvidenceProvenanceSchema),
  hasStaleEvidence: z.boolean(),
  staleWarnings: z.array(EvidenceStaleWarningSchema).optional(),
  hasUnavailableEvidence: z.boolean(),
  hasVerifiedDeploymentReachability: z.boolean(),
});
export type AssessmentEvidenceTrust = z.infer<
  typeof AssessmentEvidenceTrustSchema
>;

export const EVIDENCE_LABELS = {
  verified: "Verified",
  fetched: "Fetched",
  self_reported: "Self-reported",
  stale: "Stale",
  unavailable: "Unavailable",
} as const;

export type EvidenceLabel = keyof typeof EVIDENCE_LABELS;

export const OwnershipAttributionSchema = z.object({
  status: z.enum(["attributed", "incomplete"]),
  bindings: z.array(
    z.object({
      accountId: z.string().min(1),
      platform: PlatformSchema,
      handle: z.string().min(1),
      proofId: z.string().min(1),
    }),
  ),
});
export type OwnershipAttribution = z.infer<typeof OwnershipAttributionSchema>;
