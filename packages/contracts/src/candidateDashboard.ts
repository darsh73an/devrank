import { z } from "zod";
import { ReportPlatformMetricsSchema } from "./candidateReport";
import { IdSchema, IsoDateTimeSchema } from "./common";
import { ProfessionalProfileSchema } from "./professionalProfile";
import { PlatformSchema } from "./roles";

export const CandidateDashboardSchema = z.object({
  profile: ProfessionalProfileSchema.pick({
    headline: true,
    completeness: true,
  }),
  observations: z
    .array(
      z.object({
        platform: PlatformSchema,
        handle: z.string(),
        fetchedAt: IsoDateTimeSchema,
        metrics: ReportPlatformMetricsSchema,
      }),
    )
    .max(PlatformSchema.options.length),
  activity: z
    .array(
      z.object({
        id: IdSchema,
        at: IsoDateTimeSchema,
        kind: z.enum([
          "evaluation_started",
          "evaluation_completed",
          "evaluation_failed",
          "profile_published",
          "platform_verified",
          "verification_removed",
          "platform_disconnected",
          "support_reply",
          "support_status",
        ]),
        platform: PlatformSchema.optional(),
      }),
    )
    .max(12),
});
export type CandidateDashboardData = z.infer<typeof CandidateDashboardSchema>;
