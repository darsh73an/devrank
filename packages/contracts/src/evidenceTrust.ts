import { z } from "zod";

export const EvidenceProvenanceSchema = z.enum(["fetched", "self_reported"]);
export type EvidenceProvenance = z.infer<typeof EvidenceProvenanceSchema>;

export const EvidenceTrustSchema = z.object({
  provenance: EvidenceProvenanceSchema.nullable(),
  freshness: z.enum(["fresh", "stale"]).nullable(),
});
export type EvidenceTrust = z.infer<typeof EvidenceTrustSchema>;

export const AssessmentEvidenceTrustSchema = z.object({
  provenance: z.array(EvidenceProvenanceSchema),
  hasStaleEvidence: z.boolean(),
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
