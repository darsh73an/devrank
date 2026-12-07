import { z } from "zod";
import {
  DeploymentVerificationSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
} from "./assessment";
import { IdSchema, IsoDateTimeSchema, NonEmptyStringSchema } from "./common";
import { DeveloperRoleSchema, PlatformSchema } from "./roles";

export const FALLBACK_MODEL_VERSION = "deterministic-v1";

/**
 * Confidence level assigned to a deterministic candidate score.
 */
export const ConfidenceLevelSchema = z.enum([
  "high",
  "medium",
  "low",
  "insufficient",
]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const CandidateReadinessSchema = z.enum([
  "Ready",
  "Trainable",
  "Needs Growth",
  "Insufficient Data",
]);
export type CandidateReadiness = z.infer<typeof CandidateReadinessSchema>;

export const WEIGHT_SUM_TARGET = 1;
export const WEIGHT_SUM_TOLERANCE = 0.001;

/**
 * Component weight map whose values must be in [0, 1] and sum to 1.0 +/- 0.001.
 */
export const ScoringWeightsSchema = z
  .record(NonEmptyStringSchema, z.number().min(0).max(1))
  .refine((weights) => Object.keys(weights).length > 0, {
    message: "At least one scoring weight must be defined",
  })
  .refine(
    (weights) => {
      const sum = Object.values(weights).reduce(
        (total, value) => total + value,
        0,
      );
      return Math.abs(sum - WEIGHT_SUM_TARGET) <= WEIGHT_SUM_TOLERANCE;
    },
    {
      message: `Scoring weights must sum to ${WEIGHT_SUM_TARGET.toFixed(1)} within ${WEIGHT_SUM_TOLERANCE} tolerance`,
    },
  );
export type ScoringWeights = z.infer<typeof ScoringWeightsSchema>;

/**
 * Role score and data-trust classification thresholds.
 */
export const ScoringThresholdsSchema = z
  .object({
    ready: z.number().min(0).max(100),
    trainable: z.number().min(0).max(100),
    needsGrowth: z.number().min(0).max(100),
    highConfidenceTrust: z.number().min(0).max(1),
    mediumConfidenceTrust: z.number().min(0).max(1),
  })
  .refine((t) => t.ready >= t.trainable && t.trainable >= t.needsGrowth, {
    message: "Score thresholds must satisfy ready >= trainable >= needsGrowth",
  })
  .refine((t) => t.highConfidenceTrust >= t.mediumConfidenceTrust, {
    message:
      "Trust thresholds must satisfy highConfidenceTrust >= mediumConfidenceTrust",
  });
export type ScoringThresholds = z.infer<typeof ScoringThresholdsSchema>;

/**
 * Minimum evidence requirements used to flag insufficient data or required components.
 */
export const MinEvidenceRulesSchema = z.object({
  minPlatforms: z.number().int().min(0),
  requiredPlatforms: z.array(PlatformSchema),
  requiredComponents: z.array(NonEmptyStringSchema),
  minRepositories: z.number().int().min(0),
});
export type MinEvidenceRules = z.infer<typeof MinEvidenceRulesSchema>;

/**
 * Versioned role scoring rule DTO aligned with Prisma `RoleScoringRule`.
 */
export const RoleScoringRuleSchema = z.object({
  id: IdSchema,
  role: DeveloperRoleSchema,
  version: z.number().int().min(1),
  weights: ScoringWeightsSchema,
  thresholds: ScoringThresholdsSchema,
  minEvidenceRules: MinEvidenceRulesSchema,
  isActive: z.boolean(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type RoleScoringRule = z.infer<typeof RoleScoringRuleSchema>;

/**
 * Admin payload for updating a role's scoring rule configuration.
 */
export const UpdateRoleScoringRuleSchema = z.object({
  weights: ScoringWeightsSchema.optional(),
  thresholds: ScoringThresholdsSchema.optional(),
  minEvidenceRules: MinEvidenceRulesSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateRoleScoringRule = z.infer<typeof UpdateRoleScoringRuleSchema>;

/**
 * Individual deterministic scoring component result.
 */
export const ScoreComponentItemSchema = z.object({
  key: NonEmptyStringSchema,
  label: NonEmptyStringSchema,
  rawScore: z.number().min(0).max(100),
  weight: z.number().min(0).max(1),
  effectiveWeight: z.number().min(0).max(1),
  weightedScore: z.number().min(0).max(100),
  isRequired: z.boolean(),
  isAvailable: z.boolean(),
  notes: z.string().nullable().optional(),
});
export type ScoreComponentItem = z.infer<typeof ScoreComponentItemSchema>;

/**
 * Aggregate evidence summary stored alongside a candidate score snapshot.
 */
export const CandidateEvidenceSummarySchema = z
  .object({
    platformsLinked: z.number().int().min(0).default(0),
    verifiedPlatforms: z.number().int().min(0).default(0),
    repositoriesAnalyzed: z.number().int().min(0).default(0),
    deploymentsVerified: z.number().int().min(0).default(0),
    missingRequiredComponents: z.array(NonEmptyStringSchema).default([]),
    readiness: CandidateReadinessSchema.optional(),
  })
  .catchall(z.unknown());
export type CandidateEvidenceSummary = z.infer<
  typeof CandidateEvidenceSummarySchema
>;

/**
 * Candidate score snapshot DTO aligned with Prisma `CandidateScore`.
 */
export const CandidateScoreSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  role: DeveloperRoleSchema,
  overallScore: z.number().min(0).max(100),
  confidenceLevel: ConfidenceLevelSchema,
  dataTrustScore: z.number().min(0).max(1),
  isInsufficientData: z.boolean(),
  componentBreakdown: z.array(ScoreComponentItemSchema),
  evidenceSummary: CandidateEvidenceSummarySchema,
  scoredAt: IsoDateTimeSchema,
  createdAt: IsoDateTimeSchema,
});
export type CandidateScore = z.infer<typeof CandidateScoreSchema>;

/**
 * Evidence citation grounding AI-generated feedback statements.
 */
export const GroundingCitationSchema = z.object({
  sourceType: z.enum([
    "platform_snapshot",
    "repository_evidence",
    "deployment_verification",
    "score_component",
  ]),
  sourceId: IdSchema.optional(),
  label: NonEmptyStringSchema,
  detail: NonEmptyStringSchema,
});
export type GroundingCitation = z.infer<typeof GroundingCitationSchema>;

/**
 * Actionable recommendation item inside a candidate feedback report.
 */
export const FeedbackActionItemSchema = z.object({
  title: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  priority: z.enum(["high", "medium", "low"]),
  targetComponent: NonEmptyStringSchema.optional(),
  estimatedImpact: NonEmptyStringSchema.optional(),
});
export type FeedbackActionItem = z.infer<typeof FeedbackActionItemSchema>;

/**
 * Grounded AI feedback report DTO aligned with Prisma `FeedbackReport`.
 */
export const FeedbackReportSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  candidateScoreId: IdSchema,
  role: DeveloperRoleSchema,
  summary: NonEmptyStringSchema,
  strengths: z.array(NonEmptyStringSchema),
  gaps: z.array(NonEmptyStringSchema),
  actionPlan: z.array(FeedbackActionItemSchema),
  groundingCitations: z.array(GroundingCitationSchema),
  modelVersion: NonEmptyStringSchema,
  generatedAt: IsoDateTimeSchema,
  createdAt: IsoDateTimeSchema,
});
export type FeedbackReport = z.infer<typeof FeedbackReportSchema>;

/**
 * Bundled candidate assessment report combining score, AI feedback, and evidence summaries.
 */
export const CandidateAssessmentReportSchema = z.object({
  candidateProfileId: IdSchema,
  targetRole: DeveloperRoleSchema.nullable(),
  latestScore: CandidateScoreSchema.nullable(),
  feedbackReport: FeedbackReportSchema.nullable(),
  repositoryEvidences: z.array(RepositoryEvidenceSchema),
  deploymentVerifications: z.array(DeploymentVerificationSchema),
  platformSnapshots: z.array(PlatformSnapshotSummarySchema),
});
export type CandidateAssessmentReport = z.infer<
  typeof CandidateAssessmentReportSchema
>;
