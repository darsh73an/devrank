import {
  ApiSuccessResponseSchema,
  CandidateReportSchema,
  CandidateDashboardSchema,
  PublicScorecardSchema,
  ScorecardShareSchema,
  ScorecardShareStatusSchema,
} from "@devrank/contracts";

export const dashboardResponse = ApiSuccessResponseSchema(
  CandidateDashboardSchema,
);
export const reportResponse = ApiSuccessResponseSchema(CandidateReportSchema);
export const shareStatusResponse = ApiSuccessResponseSchema(
  ScorecardShareStatusSchema,
);
export const shareResponse = ApiSuccessResponseSchema(ScorecardShareSchema);
export const publicScorecardResponse = ApiSuccessResponseSchema(
  PublicScorecardSchema,
);
export type Report = ReturnType<typeof CandidateReportSchema.parse>;
export type ShareStatus = ReturnType<typeof ScorecardShareStatusSchema.parse>;
