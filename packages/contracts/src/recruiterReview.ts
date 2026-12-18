import { z } from "zod";
import { EvidenceCoverageSchema } from "./candidateReport";
import { IdSchema, IsoDateTimeSchema } from "./common";
import { RecruiterCandidateSchema, ScoringRevisionSchema } from "./jobs";
import {
  CreatePipelineEntrySchema,
  PipelineEntrySchema,
  PipelineStageSchema,
  UpdatePipelineEntrySchema,
} from "./pipeline";
import { DeveloperRoleSchema } from "./roles";
import { ScoreComponentItemSchema } from "./scoring";

export const CompareCandidatesSchema = z.strictObject({
  jobId: IdSchema,
  candidateIds: z
    .array(IdSchema)
    .min(2)
    .max(5)
    .refine((ids) => new Set(ids).size === ids.length),
  blindReview: z.boolean().optional(),
});

const comparisonComponent = ScoreComponentItemSchema.pick({
  key: true,
  weight: true,
  effectiveWeight: true,
  isRequired: true,
}).extend({
  rawScore: ScoreComponentItemSchema.shape.rawScore.nullable(),
  weightedScore: ScoreComponentItemSchema.shape.weightedScore.nullable(),
  status: EvidenceCoverageSchema,
  isLowerBound: z.boolean(),
});

export const ComparisonCandidateSchema = RecruiterCandidateSchema.omit({
  email: true,
  canViewContact: true,
  components: true,
}).extend({
  components: z.array(comparisonComponent),
  deploymentsVerified: z.number().int().nonnegative().nullable(),
  scoringRevision: ScoringRevisionSchema.nullable(),
});

export const CandidateComparisonSchema = z.object({
  jobId: IdSchema,
  role: DeveloperRoleSchema,
  blindReview: z.boolean(),
  comparableScores: z.boolean(),
  candidates: z.array(ComparisonCandidateSchema),
  summary: z.object({
    source: z.enum(["deterministic", "openai"]),
    highlights: z.array(z.string()),
  }),
});

const privateFeedback = z.string().trim().max(2000).nullable().optional();
export const ShortlistCandidateSchema = CreatePipelineEntrySchema.pick({
  candidateProfileId: true,
  notes: true,
})
  .extend({
    blindReview: z.boolean().optional(),
    overridePreferences: z.boolean().optional(),
  })
  .strict();

export const UpdateRecruiterPipelineSchema = UpdatePipelineEntrySchema.omit({
  hiredOutcome: true,
})
  .extend({
    interviewFeedback: privateFeedback,
    blindReview: z.boolean().optional(),
    expectedStage: PipelineStageSchema.optional(),
    expectedUpdatedAt: IsoDateTimeSchema.optional(),
  })
  .strict()
  .refine(({ stage, notes, recruiterRating, interviewFeedback }) =>
    [stage, notes, recruiterRating, interviewFeedback].some(
      (item) => item !== undefined,
    ),
  );

export const RecruiterDecisionKindSchema = z.enum([
  "interview",
  "accept",
  "reject",
]);

export const RecruiterDecisionSchema = z.strictObject({
  jobId: IdSchema,
  decision: RecruiterDecisionKindSchema,
  notes: UpdatePipelineEntrySchema.shape.notes,
  recruiterRating: UpdatePipelineEntrySchema.shape.recruiterRating,
  interviewFeedback: privateFeedback,
  blindReview: z.boolean().optional(),
  expectedStage: PipelineStageSchema.optional(),
  expectedUpdatedAt: IsoDateTimeSchema.optional(),
});

export const RecruiterPipelineEntrySchema = PipelineEntrySchema.extend({
  name: z.string().nullable(),
  blindReview: z.boolean(),
  interviewFeedback: z.string().nullable(),
  roleChanged: z.boolean().optional(),
  pinnedAssessment: z.enum(["none", "eligible", "withheld"]).optional(),
  availableStages: z.array(PipelineStageSchema),
  canEditInterviewFeedback: z.boolean(),
  history: z.array(
    z.object({
      from: PipelineStageSchema.nullable(),
      to: PipelineStageSchema,
      at: IsoDateTimeSchema,
      decision: RecruiterDecisionKindSchema.nullable().optional(),
    }),
  ),
});

export const RecruiterCalibrationSchema = z.object({
  minimumSampleSize: z.number().int(),
  status: z.enum(["available", "insufficient_sample"]),
  cohorts: z.array(
    ScoringRevisionSchema.extend({
      role: DeveloperRoleSchema,
      metrics: z.array(
        z.object({
          key: z.string(),
          sampleSize: z.number().int(),
          correlation: z.number().min(-1).max(1),
        }),
      ),
    }),
  ),
});
