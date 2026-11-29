import {
  ApiSuccessResponseSchema,
  CandidateComparisonSchema,
  JobPostingSchema,
  PaginationMetaSchema,
  RecruiterCalibrationSchema,
  RecruiterCandidateSchema,
  RecruiterPipelineEntrySchema,
} from "@devrank/contracts";

export const recruiterApi = "/api/v1/recruiter";
export const jobResponse = ApiSuccessResponseSchema(JobPostingSchema);
export const candidateResponse = ApiSuccessResponseSchema(
  RecruiterCandidateSchema,
);
export const comparisonResponse = ApiSuccessResponseSchema(
  CandidateComparisonSchema,
);
export const calibrationResponse = ApiSuccessResponseSchema(
  RecruiterCalibrationSchema,
);
export const entryResponse = ApiSuccessResponseSchema(
  RecruiterPipelineEntrySchema,
);

function paginated<T extends Parameters<typeof ApiSuccessResponseSchema>[0]>(
  item: T,
) {
  return ApiSuccessResponseSchema(item.array())
    .extend({ meta: PaginationMetaSchema })
    .transform(({ data, meta }) => ({ data: { items: data, meta } }));
}

export const jobsResponse = paginated(JobPostingSchema);
export const candidatesResponse = paginated(RecruiterCandidateSchema);
export const pipelineResponse = paginated(RecruiterPipelineEntrySchema);

export type Candidate = ReturnType<typeof RecruiterCandidateSchema.parse>;
export type Comparison = ReturnType<typeof CandidateComparisonSchema.parse>;
export type Entry = ReturnType<typeof RecruiterPipelineEntrySchema.parse>;
export type Calibration = ReturnType<typeof RecruiterCalibrationSchema.parse>;
