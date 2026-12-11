import { z } from "zod";
import { IsoDateTimeSchema } from "./common";

export const PlatformFailureReasonSchema = z.enum([
  "rate_limited",
  "timeout",
  "network_error",
  "http_error",
  "invalid_response",
  "not_found",
  "graphql_error",
  "access_unavailable",
]);
export type PlatformFailureReason = z.infer<typeof PlatformFailureReasonSchema>;

export const PlatformFailureSchema = z.object({
  reason: PlatformFailureReasonSchema,
  status: z.number().int().min(100).max(599).optional(),
  retryAt: IsoDateTimeSchema.optional(),
});
export type PlatformFailure = z.infer<typeof PlatformFailureSchema>;

const codeforcesFailure = z.object({
  status: z.literal("FAILED"),
  comment: z.string(),
});

export function classifyCodeforcesFailure(data: unknown, status: number) {
  const comment = codeforcesFailure.safeParse(data).data?.comment.slice(0, 512);
  if (!comment) return;
  if (/^call limit exceeded\b/i.test(comment)) return "rate_limited";
  if (
    (status < 300 || status === 400 || status === 404) &&
    /\b(?:user|handle)\b.*\b(?:not found|does not exist)\b/i.test(comment)
  )
    return "not_found";
}
