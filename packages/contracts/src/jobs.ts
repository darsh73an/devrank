import { z } from "zod";
import {
  AssessmentEvidenceTrustSchema,
  AssessmentFreshnessSchema,
} from "./evidenceTrust";
import {
  EmailSchema,
  HttpUrlSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
  PaginationQuerySchema,
} from "./common";
import {
  DeveloperRoleSchema,
  ExperienceLevelSchema,
  PlatformSchema,
} from "./roles";
import { EvidenceCoverageSchema } from "./candidateReport";
import {
  CandidateReadinessSchema,
  ConfidenceLevelSchema,
  ScoreComponentItemSchema,
} from "./scoring";

/**
 * Job posting lifecycle statuses aligned with Prisma `JobStatus`.
 */
export const JobStatusSchema = z.enum(["draft", "open", "closed"]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

const QueryBooleanSchema = z.preprocess((value) => {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return value;
}, z.boolean());

const QueryStringArraySchema = z.preprocess(
  (value) => {
    if (typeof value === "string") {
      const items = value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      return items.length > 0 ? items : undefined;
    }
    return value;
  },
  z.array(NonEmptyStringSchema.max(60)).max(20),
);

const readinessCriteria = z
  .array(CandidateReadinessSchema)
  .max(4)
  .refine((items) => new Set(items).size === items.length);

/**
 * Request payload to create a role-specific job posting.
 */
export const CreateJobPostingSchema = z.object({
  title: NonEmptyStringSchema.max(160),
  description: NonEmptyStringSchema.max(5000),
  targetRole: DeveloperRoleSchema,
  experienceLevel: ExperienceLevelSchema.nullable().optional(),
  location: NonEmptyStringSchema.max(120).nullable().optional(),
  isRemote: z.boolean().default(false),
  minScore: z.number().min(0).max(100).nullable().optional(),
  requiredSkills: z.array(NonEmptyStringSchema.max(60)).max(20).default([]),
  acceptedReadiness: readinessCriteria.default([]),
  blindReview: z.boolean().default(false),
  status: JobStatusSchema.default("draft"),
});
export type CreateJobPosting = z.infer<typeof CreateJobPostingSchema>;

/**
 * Partial update payload for an existing job posting.
 */
export const UpdateJobPostingSchema = z.object({
  title: NonEmptyStringSchema.max(160).optional(),
  description: NonEmptyStringSchema.max(5000).optional(),
  targetRole: DeveloperRoleSchema.optional(),
  experienceLevel: ExperienceLevelSchema.nullable().optional(),
  location: NonEmptyStringSchema.max(120).nullable().optional(),
  isRemote: z.boolean().optional(),
  minScore: z.number().min(0).max(100).nullable().optional(),
  requiredSkills: z.array(NonEmptyStringSchema.max(60)).max(20).optional(),
  acceptedReadiness: readinessCriteria.optional(),
  blindReview: z.boolean().optional(),
  status: JobStatusSchema.optional(),
});
export type UpdateJobPosting = z.infer<typeof UpdateJobPostingSchema>;

/**
 * Query parameters for filtering and paginating job postings.
 */
export const JobPostingQuerySchema = PaginationQuerySchema.extend({
  targetRole: DeveloperRoleSchema.optional(),
  experienceLevel: ExperienceLevelSchema.optional(),
  status: JobStatusSchema.optional(),
  isRemote: QueryBooleanSchema.optional(),
  search: NonEmptyStringSchema.max(120).optional(),
});
export type JobPostingQuery = z.infer<typeof JobPostingQuerySchema>;

/**
 * Job posting DTO aligned with Prisma `JobPosting`.
 */
export const JobPostingSchema = z.object({
  id: IdSchema,
  recruiterProfileId: IdSchema,
  title: NonEmptyStringSchema,
  description: NonEmptyStringSchema,
  targetRole: DeveloperRoleSchema,
  experienceLevel: ExperienceLevelSchema.nullable(),
  location: z.string().nullable(),
  isRemote: z.boolean(),
  minScore: z.number().min(0).max(100).nullable(),
  requiredSkills: z.array(NonEmptyStringSchema),
  acceptedReadiness: readinessCriteria.default([]),
  blindReview: z.boolean().default(false),
  status: JobStatusSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type JobPosting = z.infer<typeof JobPostingSchema>;

/**
 * Query parameters for recruiter discovery of opted-in candidates.
 */
export const CandidateDiscoveryQuerySchema = PaginationQuerySchema.extend({
  targetRole: DeveloperRoleSchema.optional(),
  experienceLevel: ExperienceLevelSchema.optional(),
  minScore: z.coerce.number().min(0).max(100).optional(),
  minDataTrust: z.coerce.number().min(0).max(1).optional(),
  skills: QueryStringArraySchema.optional(),
  includeExceptions: QueryBooleanSchema.optional(),
  search: NonEmptyStringSchema.max(120).optional(),
  jobId: IdSchema.optional(),
  readiness: CandidateReadinessSchema.optional(),
  verifiedPlatform: PlatformSchema.optional(),
  evidenceAvailable: QueryBooleanSchema.optional(),
  freshness: AssessmentFreshnessSchema.optional(),
  blindReview: QueryBooleanSchema.optional(),
  sort: z.enum(["score", "trust", "recent"]).optional(),
});
export type CandidateDiscoveryQuery = z.infer<
  typeof CandidateDiscoveryQuerySchema
>;

/**
 * Consented candidate summary item returned in recruiter talent discovery.
 */
export const CandidateDiscoveryItemSchema = z.object({
  candidateProfileId: IdSchema,
  userId: IdSchema,
  name: NonEmptyStringSchema.nullable(),
  email: EmailSchema.nullable(),
  targetRole: DeveloperRoleSchema.nullable(),
  experienceLevel: ExperienceLevelSchema.nullable(),
  location: z.string().nullable(),
  portfolioUrl: HttpUrlSchema.nullable(),
  assessmentWithheldReason: z.string().nullable().optional(),
  overallScore: z.number().min(0).max(100).nullable(),
  confidenceLevel: ConfidenceLevelSchema.nullable(),
  dataTrustScore: z.number().min(0).max(1).nullable(),
  isInsufficientData: z.boolean(),
  verifiedPlatforms: z.array(PlatformSchema),
  topSkills: z.array(NonEmptyStringSchema),
  canOutreach: z.boolean(),
  canViewContact: z.boolean(),
  scoredAt: IsoDateTimeSchema.nullable(),
});
export type CandidateDiscoveryItem = z.infer<
  typeof CandidateDiscoveryItemSchema
>;

export const RecruiterMatchSummarySchema = z.object({
  strengths: z
    .array(
      ScoreComponentItemSchema.pick({
        key: true,
        weightedScore: true,
      }),
    )
    .max(2),
  componentGaps: z.array(
    ScoreComponentItemSchema.pick({ key: true }).extend({
      kind: z.enum(["missing", "unavailable", "partial", "zero"]),
    }),
  ),
  missingPlatforms: z.array(PlatformSchema),
  platformShortfall: z.number().int().nonnegative().nullable(),
  repositoryShortfall: z.number().int().nonnegative().nullable(),
});
export type RecruiterMatchSummary = z.infer<typeof RecruiterMatchSummarySchema>;

export const ScoringRevisionSchema = z.object({
  scoringVersion: z.number().int().positive(),
  scoringRuleVersion: z.number().int().positive(),
  scoringRuleHash: z.string().regex(/^[a-f0-9]{64}$/),
});

export const RecruiterCandidateSchema = CandidateDiscoveryItemSchema.omit({
  userId: true,
  location: true,
  portfolioUrl: true,
}).extend({
  blindReview: z.boolean(),
  readiness: CandidateReadinessSchema.nullable(),
  evidenceAvailable: z.boolean(),
  evidenceTrust: AssessmentEvidenceTrustSchema.optional(),
  scoringRevision: ScoringRevisionSchema.nullable().optional(),
  matchSummary: RecruiterMatchSummarySchema.optional(),
  skillOverlap: z.object({
    matched: z.array(z.string()),
    missing: z.array(z.string()),
  }),
  components: z.array(
    z.object({
      key: z.string(),
      rawScore: z.number().min(0).max(100).nullable(),
      weightedScore: ScoreComponentItemSchema.shape.weightedScore
        .nullable()
        .optional(),
      effectiveWeight:
        ScoreComponentItemSchema.shape.effectiveWeight.optional(),
      isRequired: z.boolean(),
      status: EvidenceCoverageSchema,
      isLowerBound: z.boolean(),
    }),
  ),
});
