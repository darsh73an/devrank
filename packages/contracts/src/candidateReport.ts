import { z } from "zod";
import {
  DeploymentVerificationSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
  RepositoryQualityFlagSchema,
} from "./assessment";
import {
  AssessmentEvidenceTrustSchema,
  AssessmentFreshnessSchema,
  EvidenceTrustSchema,
} from "./evidenceTrust";
import { CodeAnalysisReportSchema } from "./codeAnalysis";
import { IdSchema, IsoDateTimeSchema } from "./common";
import { DeveloperRoleSchema, PlatformSchema } from "./roles";
import {
  CandidateAssessmentReportSchema,
  CandidateEvidenceSummarySchema,
  CandidateReadinessSchema,
  CandidateScoreSchema,
  FeedbackReportSchema,
  ScoreComponentItemSchema,
} from "./scoring";

export const CandidateReportQuerySchema = z.strictObject({
  scoreId: IdSchema.optional(),
  role: DeveloperRoleSchema.optional(),
});

export const EvidenceCoverageSchema = z.enum([
  "observed",
  "missing",
  "unavailable",
]);
const count = z.number().int().nonnegative();
const coverage = z.object({
  key: z.string(),
  status: EvidenceCoverageSchema,
  isLowerBound: z.boolean(),
});

export const CandidateScoreDifferenceSchema = z.object({
  priorScoreId: IdSchema,
  currentScoreId: IdSchema,
  overallScoreDelta: z.number().min(-100).max(100),
  dataTrustScoreDelta: z.number().min(-1).max(1).nullable(),
  components: z.array(
    z.object({
      key: z.string(),
      previousAvailable: z.boolean(),
      currentAvailable: z.boolean(),
      rawScoreDelta: z.number().min(-100).max(100).nullable(),
      weightedScoreDelta: z.number().min(-100).max(100).nullable(),
      effectiveWeightDelta: z.number().min(-1).max(1),
    }),
  ),
});

const assessmentFields = CandidateScoreSchema.pick({
  role: true,
  confidenceLevel: true,
  scoredAt: true,
  isInsufficientData: true,
}).extend({
  overallScore: CandidateScoreSchema.shape.overallScore.nullable(),
  dataTrustScore: CandidateScoreSchema.shape.dataTrustScore.nullable(),
  readiness: CandidateReadinessSchema.nullable(),
});

export const PublicScorecardSchema = assessmentFields.extend({
  freshness: AssessmentFreshnessSchema.optional(),
  scoringVersion: z.number().int().positive().optional(),
  scoringRuleVersion: z.number().int().positive().optional(),
  confidenceLevel: assessmentFields.shape.confidenceLevel.nullable(),
  assessmentWithheldReason: z.string().nullable().optional(),
  verifiedOwnershipPlatforms: z.array(PlatformSchema).optional(),
  componentCoverage: z
    .object({
      observed: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    })
    .optional(),
  expiresAt: IsoDateTimeSchema,
});
export const ScorecardTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const CreateScorecardShareSchema = z.strictObject({
  scoreId: IdSchema.optional(),
  expiresInSeconds: z
    .number()
    .int()
    .min(60)
    .max(30 * 86_400)
    .optional(),
});
export const ScorecardShareSchema = z.object({
  token: ScorecardTokenSchema,
  path: z.string(),
  expiresAt: IsoDateTimeSchema,
});

export const ScorecardShareStatusSchema = z.object({
  activeLink: z
    .object({ scoreId: IdSchema, expiresAt: IsoDateTimeSchema })
    .nullable(),
});

export const ResumeStatusSchema = z.object({
  hasResume: z.boolean(),
  maxBytes: z.number().int().positive(),
});

export const ResumeUploadSchema = z.object({
  id: IdSchema,
  sizeBytes: count,
  uploadedAt: IsoDateTimeSchema,
});

const scoreHistoryItem = assessmentFields.extend({ id: IdSchema });
const scoreHistoryComparison = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("comparable"),
    difference: CandidateScoreDifferenceSchema,
  }),
  z.object({
    status: z.enum([
      "selected",
      "insufficient_data",
      "selected_insufficient_data",
      "unknown_configuration",
      "incompatible",
    ]),
  }),
]);
const scoreValue = CandidateScoreSchema.shape.overallScore;
export const ReportScoringVersionsSchema = z.object({
  scoringVersion: z.number().int().positive().optional().catch(undefined),
  scoringRuleVersion: z.number().int().positive().optional().catch(undefined),
});
export const ScoreHistoryItemSchema = scoreHistoryItem.extend({
  ...ReportScoringVersionsSchema.shape,
  comparison: scoreHistoryComparison.optional(),
});
export const ReportScoreExplanationSchema = z.object({
  readyThreshold: scoreValue.optional(),
  trainableThreshold: scoreValue.optional(),
  trustCounts: z
    .object({ fetched: count, verified: count, self_reported: count })
    .optional(),
});
export const ReportScoreSchema = scoreHistoryItem.extend({
  ...ReportScoringVersionsSchema.shape,
  collectionRunId: IdSchema,
  explanation: ReportScoreExplanationSchema.optional(),
  componentBreakdown: z.array(
    ScoreComponentItemSchema.omit({ notes: true }).extend({
      ...coverage.shape,
      rawScore: ScoreComponentItemSchema.shape.rawScore.nullable(),
    }),
  ),
  evidenceSummary: CandidateEvidenceSummarySchema.strip(),
});

export const ReportPlatformMetricsSchema = z.object({
  problemsSolved: count.nullish(),
  problemsSolvedIsLowerBound: z.boolean().optional(),
  easySolved: count.nullish(),
  mediumSolved: count.nullish(),
  hardSolved: count.nullish(),
  contestsParticipated: count.nullish(),
  contestRating: z.number().nullish(),
  publicRepositoryCount: count.optional(),
  eligibleRepositoryCount: count.optional(),
  commitCount: count.nullish(),
  commitCountIsLowerBound: z.boolean().optional(),
});

const sha = z.string().regex(/^[a-f0-9]{40}$/i);
export const ReportRepositoryProvenanceSchema = z.object({
  source: z.enum(["github_rest", "gitlab_rest"]),
  commitSha: sha.nullable(),
  treeSha: sha.nullable(),
  files: z.array(
    z.object({
      path: z.string().min(1).max(4096),
      blobSha: sha,
      signal: z.string(),
      basis: z.enum(["file_contents", "tree_path"]),
    }),
  ),
});

const repositoryName = z
  .string()
  .regex(/^[a-z\d_][a-z\d_.-]*\/[a-z\d_.-]+$/i)
  .refine((name) => !/\/\.{1,2}$/.test(name));

export const GitlabProjectSummarySchema = z.object({
  projectCommitCount: count,
  projectCommitCountIsLowerBound: z.boolean(),
  lastActivityAt: IsoDateTimeSchema,
  primaryLanguage: z.string().max(80).nullable(),
});
export const ReportRepositoryQualityExclusionSchema = z.object({
  platform: z.literal("gitlab").optional(),
  repoFullName: repositoryName,
  reason: z.enum(["starter_template", "duplicate_tree"]),
  duplicateOf: repositoryName.optional(),
  provenance: z.object({
    commitSha: sha.optional(),
    treeSha: sha.optional(),
    files: z
      .array(z.object({ path: z.string().min(1), blobSha: sha }))
      .optional(),
  }),
});

export const CandidateReportEvidenceSchema = z.object({
  scoreId: IdSchema.nullable(),
  evidenceTrust: AssessmentEvidenceTrustSchema.optional(),
  collectionRunId: IdSchema.nullable(),
  componentCoverage: z.array(coverage),
  missingRequiredComponents: z.array(z.string()),
  missingPlatforms: z.array(PlatformSchema),
  platformShortfall: count.nullable(),
  repositoryShortfall: count.nullable(),
  verifiedOwnershipPlatforms: z.array(PlatformSchema),
  ownershipAttributionKnown: z.boolean().optional(),
  platformSnapshots: z.array(
    PlatformSnapshotSummarySchema.pick({
      id: true,
      platform: true,
      collectionMethod: true,
    }).extend({
      fetchedAt: PlatformSnapshotSummarySchema.shape.fetchedAt.nullish(),
      origin: z.enum(["fetched", "self_reported"]).nullable(),
      metrics: ReportPlatformMetricsSchema,
      evidenceTrust: EvidenceTrustSchema.optional(),
    }),
  ),
  codingObservations: z.array(
    z.object({
      platform: PlatformSchema,
      origin: z.enum(["fetched", "self_reported"]),
      snapshotId: IdSchema.nullable(),
      metrics: ReportPlatformMetricsSchema,
      evidenceTrust: EvidenceTrustSchema.optional(),
    }),
  ),
  repositoryQualityExclusions:
    ReportRepositoryQualityExclusionSchema.array().optional(),
  repositoryEvidences: z.array(
    RepositoryEvidenceSchema.pick({
      id: true,
      repoFullName: true,
      repoUrl: true,
      commitCount: true,
      qualityScore: true,
    }).extend({
      origin: z.literal("fetched"),
      status: z.enum(["complete", "partial", "empty", "unavailable"]),
      commitCountIsLowerBound: z.boolean(),
      gitlabProject: GitlabProjectSummarySchema.optional(),
      provenance: ReportRepositoryProvenanceSchema.nullable(),
      qualityFlags: RepositoryQualityFlagSchema.array().max(5).optional(),
      evidenceTrust: EvidenceTrustSchema.optional(),
    }),
  ),
  deploymentVerifications: z.array(
    DeploymentVerificationSchema.pick({
      id: true,
      url: true,
      httpStatus: true,
      hasSsl: true,
    }).extend({
      verifiedAt: DeploymentVerificationSchema.shape.verifiedAt.nullish(),
      evidenceTrust: EvidenceTrustSchema.optional(),
      status: z.enum([
        "verified_reachability",
        "observed_failure",
        "unavailable",
      ]),
    }),
  ),
});

export const CandidateReportSchema = CandidateAssessmentReportSchema.pick({
  candidateProfileId: true,
  targetRole: true,
}).extend({
  assessmentWithheldReason: z.string().nullable().optional(),
  newerPrivateScoreId: IdSchema.optional(),
  supportedScore: ReportScoreSchema.omit({ collectionRunId: true })
    .extend({
      freshness: AssessmentFreshnessSchema.optional(),
      verifiedOwnershipPlatforms: z.array(PlatformSchema).optional(),
    })
    .nullable()
    .optional(),
  latestScore: ReportScoreSchema.nullable(),
  difference: CandidateScoreDifferenceSchema.nullable(),
  history: z.array(ScoreHistoryItemSchema),
  comparisonBaseline: ScoreHistoryItemSchema.optional(),
  feedbackReport: FeedbackReportSchema.extend({
    source: z.enum(["openai", "deterministic", "unknown"]),
    advisory: z.literal(true),
  }).nullable(),
  codeAnalysisReports: z.array(
    CodeAnalysisReportSchema.extend({ advisory: z.literal(true) }),
  ),
  evidence: CandidateReportEvidenceSchema,
});

export const CANDIDATE_REPORT_EXPORT_SCHEMA_VERSION = 1;

export const CandidateReportExportDataSchema = CandidateReportSchema.pick({
  assessmentWithheldReason: true,
  supportedScore: true,
  targetRole: true,
  difference: true,
  history: true,
}).extend({
  latestScore: ReportScoreSchema.omit({ collectionRunId: true }).extend({
    scoringVersion: z.number().int().positive().nullable().default(null),
    scoringRuleVersion: z.number().int().positive().nullable().default(null),
    readinessExplanation: z.string(),
  }),
  feedbackReport: CandidateReportSchema.shape.feedbackReport
    .unwrap()
    .omit({
      id: true,
      candidateProfileId: true,
      candidateScoreId: true,
      modelVersion: true,
    })
    .nullable(),
  codeAnalysisReports: z.array(
    CandidateReportSchema.shape.codeAnalysisReports.element
      .omit({ modelVersion: true })
      .strip(),
  ),
  evidence: CandidateReportEvidenceSchema.omit({ collectionRunId: true }),
});

export const CandidateReportExportSchema = z.object({
  schemaVersion: z.literal(CANDIDATE_REPORT_EXPORT_SCHEMA_VERSION),
  exportedAt: IsoDateTimeSchema,
  report: CandidateReportExportDataSchema,
});
