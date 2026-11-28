import {
  IsoDateTimeSchema,
  PlatformHandleSchema,
  PlatformSnapshotSummarySchema,
  PLATFORM_METADATA,
  type PlatformSnapshot,
} from "@devrank/contracts";
import { z } from "zod";
import type { RunScope } from "./state";

const count = z.number().int().nonnegative().nullish();
const snapshotSchema = PlatformSnapshotSummarySchema.extend({
  platform: z.enum(["codeforces", "leetcode"]),
  collectionMethod: z.literal("auto_fetched"),
  trustWeight: z.literal(1),
  normalizedMetrics: z.object({
    handle: PlatformHandleSchema,
    problemsSolved: count,
    problemsSolvedIsLowerBound: z.boolean().optional(),
    easySolved: count,
    mediumSolved: count,
    hardSolved: count,
    contestsParticipated: count,
    contestRating: z.number().nullish(),
    maxRating: z.number().nullish(),
    globalRank: count,
    streakDays: count,
    totalActiveDays: count,
    submissionCount: count,
    acceptedSubmissionCount: count,
    submissionHistoryComplete: z.boolean().optional(),
    lastSubmissionAt: IsoDateTimeSchema.nullish(),
    profileCreatedAt: IsoDateTimeSchema.optional(),
    issues: z.tuple([]),
    manualFallbackRequired: z.literal(false).optional(),
    provenance: z.object({
      source: z.enum(["codeforces_api", "leetcode_graphql"]),
      submissionLimit: z.number().int().positive().optional(),
    }),
  }),
});

export function readCodingObservation(
  value: unknown,
  scope: RunScope,
  platform: "codeforces" | "leetcode",
  handle: string,
): PlatformSnapshot | undefined {
  const snapshot = snapshotSchema.safeParse(value).data;
  if (
    !snapshot ||
    snapshot.platform !== platform ||
    snapshot.candidateProfileId !== scope.candidateProfileId
  )
    return;
  const {
    handle: observedHandle,
    provenance,
    ...metrics
  } = snapshot.normalizedMetrics;
  if (
    observedHandle.toLowerCase() !== handle.toLowerCase() ||
    provenance.source !==
      (platform === "codeforces" ? "codeforces_api" : "leetcode_graphql")
  )
    return;
  const queries = new URLSearchParams({ handle: observedHandle });
  const profileQuery = new URLSearchParams({
    handles: handle,
    checkHistoricHandles: "false",
  });
  return {
    ...snapshot,
    ...scope,
    rawPayload: {},
    normalizedMetrics: {
      ...metrics,
      handle: observedHandle,
      profileUrl: PLATFORM_METADATA[platform].buildProfileUrl(observedHandle),
      provenance:
        platform === "codeforces"
          ? {
              ...provenance,
              profileEndpoint: `https://codeforces.com/api/user.info?${profileQuery}`,
              ratingEndpoint: `https://codeforces.com/api/user.rating?${queries}`,
              submissionsEndpoint: `https://codeforces.com/api/user.status?${queries}`,
              submissionScope:
                "public submissions returned by user.status, newest first",
              contestScope: "rated contests returned by user.rating",
            }
          : {
              source: provenance.source,
              endpoint: "https://leetcode.com/graphql/",
              operationName: "DevRankCodingEvidence",
              activityScope:
                "default public profile calendar returned by LeetCode",
              contestScope: "attended contests in the returned ranking history",
            },
    },
  };
}
