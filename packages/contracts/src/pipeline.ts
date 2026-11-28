import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "./common";

/**
 * Recruitment pipeline stages aligned with Prisma `PipelineStage`.
 */
export const PipelineStageSchema = z.enum([
  "shortlisted",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
]);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export interface PipelineStageMetadata {
  stage: PipelineStage;
  label: string;
  description: string;
  order: number;
  isTerminal: boolean;
}

export const PIPELINE_STAGE_METADATA: Record<
  PipelineStage,
  PipelineStageMetadata
> = {
  shortlisted: {
    stage: "shortlisted",
    label: "Shortlisted",
    description: "Candidate added to the role shortlist for initial review.",
    order: 1,
    isTerminal: false,
  },
  screening: {
    stage: "screening",
    label: "Screening",
    description:
      "Recruiter is reviewing assessment evidence or conducting initial screening.",
    order: 2,
    isTerminal: false,
  },
  interview: {
    stage: "interview",
    label: "Interview",
    description:
      "Candidate is actively progressing through technical interviews.",
    order: 3,
    isTerminal: false,
  },
  offer: {
    stage: "offer",
    label: "Offer",
    description: "Employment offer extended and awaiting candidate response.",
    order: 4,
    isTerminal: false,
  },
  hired: {
    stage: "hired",
    label: "Hired",
    description: "Candidate accepted the offer and was hired for the role.",
    order: 5,
    isTerminal: true,
  },
  rejected: {
    stage: "rejected",
    label: "Rejected",
    description: "Candidate was not selected to advance further for the role.",
    order: 6,
    isTerminal: true,
  },
};

/**
 * Request payload to add a candidate to a job posting's recruitment pipeline.
 */
export const CreatePipelineEntrySchema = z.object({
  jobPostingId: IdSchema,
  candidateProfileId: IdSchema,
  stage: PipelineStageSchema.default("shortlisted"),
  notes: z.string().trim().max(2000).nullable().optional(),
  recruiterRating: z.number().int().min(1).max(5).nullable().optional(),
});
export type CreatePipelineEntry = z.infer<typeof CreatePipelineEntrySchema>;

/**
 * Request payload to update a candidate's stage, notes, rating, or hiring outcome.
 */
export const UpdatePipelineEntrySchema = z.object({
  stage: PipelineStageSchema.optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  recruiterRating: z.number().int().min(1).max(5).nullable().optional(),
  hiredOutcome: z.boolean().nullable().optional(),
});
export type UpdatePipelineEntry = z.infer<typeof UpdatePipelineEntrySchema>;

/**
 * Pipeline entry DTO aligned with Prisma `PipelineEntry`.
 */
export const PipelineEntrySchema = z.object({
  id: IdSchema,
  jobPostingId: IdSchema,
  candidateProfileId: IdSchema,
  stage: PipelineStageSchema,
  notes: z.string().nullable(),
  recruiterRating: z.number().int().min(1).max(5).nullable(),
  hiredOutcome: z.boolean().nullable(),
  updatedByUserId: IdSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type PipelineEntry = z.infer<typeof PipelineEntrySchema>;
