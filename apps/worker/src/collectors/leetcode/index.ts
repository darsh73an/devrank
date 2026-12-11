import { PLATFORM_METADATA, PlatformHandleSchema } from "@devrank/contracts";
import { z } from "zod";
import {
  CodingRequestError,
  codingInputSchema,
  collectionIssue,
  createCodingClient,
  createCodingSnapshot,
  type CodingCollectorOptions,
} from "../coding";

const endpoint = "https://leetcode.com/graphql/";
const operationName = "DevRankCodingEvidence";
const query = `query ${operationName}($username: String!) {
  matchedUser(username: $username) {
    username
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    userCalendar { streak totalActiveDays }
  }
  userContestRanking(username: $username) {
    attendedContestsCount rating globalRanking
  }
  userContestRankingHistory(username: $username) {
    attended rating ranking problemsSolved totalProblems
    contest { title startTime }
  }
}`;

const count = z.number().int().nonnegative();
const rating = z.number().nonnegative().nullable();
const profileSchema = z.object({
  username: PlatformHandleSchema,
  submitStatsGlobal: z.unknown().optional(),
  userCalendar: z.unknown().optional(),
});
const difficulty = z.enum(["All", "Easy", "Medium", "Hard"]);
const solveStatsSchema = z.object({
  acSubmissionNum: z
    .array(z.object({ difficulty, count }))
    .length(4)
    .refine((rows) => new Set(rows.map((row) => row.difficulty)).size === 4),
});
const calendarSchema = z
  .object({ streak: count, totalActiveDays: count })
  .nullable();
const contestRankingSchema = z
  .object({
    attendedContestsCount: count,
    rating,
    globalRanking: count.nullable(),
  })
  .nullable();
const contestHistorySchema = z
  .array(
    z.object({
      attended: z.boolean(),
      rating,
      ranking: count.nullable(),
      problemsSolved: count,
      totalProblems: count,
      contest: z.object({
        title: z.string(),
        startTime: count.max(253_402_300_799),
      }),
    }),
  )
  .nullable();
const envelopeSchema = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z
    .array(
      z.object({
        message: z.string(),
        path: z.array(z.union([z.string(), count])).optional(),
      }),
    )
    .optional(),
});

type LeetCodeStage =
  "profile" | "solved" | "activity" | "ranking" | "contest_history";

export function createLeetCodeCollector(
  options: CodingCollectorOptions & {
    /** Supply a transport with LeetCode's permission for automated GraphQL access. */
    authorizedFetch?: typeof fetch;
  } = {},
) {
  const request =
    options.authorizedFetch &&
    createCodingClient(options.authorizedFetch, options);
  const createSnapshot = createCodingSnapshot("leetcode", options);

  return async function collectLeetCode(
    rawInput: z.input<typeof codingInputSchema>,
  ) {
    const input = codingInputSchema.parse(rawInput);
    const issues: ReturnType<typeof collectionIssue<LeetCodeStage>>[] = [];
    const missingSnapshot = {
      snapshot: null,
      manualFallbackRequired: true,
      issues,
    };

    try {
      if (!request) throw new CodingRequestError("access_unavailable");
      const { data, status } = await request(endpoint, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          operationName,
          query,
          variables: { username: input.handle },
        }),
      });
      const envelope = envelopeSchema.safeParse(data).data;
      if (!envelope) throw new CodingRequestError("invalid_response", status);
      const errors = envelope.errors ?? [];
      const fields = envelope.data;

      function hasError(path: string[]) {
        return errors.some((error) => {
          const errorPath = error.path ?? [];
          return errorPath
            .slice(0, path.length)
            .every((part, index) => part === path[index]);
        });
      }

      const identityError = hasError(["matchedUser", "username"]);
      const missingUserError = errors.some(({ message }) =>
        /\b(?:user|username)\b.*\b(?:not found|does not exist)\b/i.test(
          message.slice(0, 512),
        ),
      );
      if (
        (fields?.matchedUser === null && !identityError) ||
        (fields?.matchedUser == null && missingUserError)
      )
        throw new CodingRequestError("not_found", status);
      if (identityError || (!fields && errors.length))
        throw new CodingRequestError("graphql_error", status);
      const profile = profileSchema.safeParse(fields?.matchedUser).data;
      if (profile?.username.toLowerCase() !== input.handle.toLowerCase())
        throw new CodingRequestError("invalid_response", status);

      function readSection<T>(
        stage: LeetCodeStage,
        path: string[],
        schema: z.ZodType<T>,
        value: unknown,
      ) {
        const affected = hasError(path);
        const parsed = schema.safeParse(value);
        if (!affected && parsed.success) return parsed.data;
        issues.push(
          collectionIssue(
            stage,
            new CodingRequestError(
              affected ? "graphql_error" : "invalid_response",
              status,
            ),
          ),
        );
      }

      const stats = readSection(
        "solved",
        ["matchedUser", "submitStatsGlobal"],
        solveStatsSchema,
        profile.submitStatsGlobal,
      );
      const calendar = readSection(
        "activity",
        ["matchedUser", "userCalendar"],
        calendarSchema,
        profile.userCalendar,
      );
      const ranking = readSection(
        "ranking",
        ["userContestRanking"],
        contestRankingSchema,
        fields?.userContestRanking,
      );
      const history = readSection(
        "contest_history",
        ["userContestRankingHistory"],
        contestHistorySchema,
        fields?.userContestRankingHistory,
      );
      if (!stats && !calendar && !ranking && !history) return missingSnapshot;
      const manualFallbackRequired = issues.length > 0;

      const solved = new Map(
        stats?.acSubmissionNum.map(({ difficulty, count }) => [
          difficulty,
          count,
        ]),
      );
      const attended = history?.filter(({ attended }) => attended);
      let maxRating: number | null = null;
      for (const contest of attended ?? []) {
        if (contest.rating !== null)
          maxRating = Math.max(maxRating ?? contest.rating, contest.rating);
      }

      const snapshot = createSnapshot(
        input,
        {
          matchedUser: {
            username: profile.username,
            submitStatsGlobal: stats ?? null,
            userCalendar: calendar ?? null,
          },
          userContestRanking: ranking ?? null,
          userContestRankingHistory: history ?? null,
        },
        {
          handle: profile.username,
          profileUrl: PLATFORM_METADATA.leetcode.buildProfileUrl(
            profile.username,
          ),
          problemsSolved: solved.get("All") ?? null,
          easySolved: solved.get("Easy") ?? null,
          mediumSolved: solved.get("Medium") ?? null,
          hardSolved: solved.get("Hard") ?? null,
          streakDays: calendar?.streak ?? null,
          totalActiveDays: calendar?.totalActiveDays ?? null,
          contestRating: ranking?.rating ?? null,
          globalRank: ranking?.globalRanking ?? null,
          maxRating,
          contestsParticipated:
            ranking?.attendedContestsCount ?? attended?.length ?? null,
          contestHistory:
            attended?.map(
              ({
                contest,
                rating,
                ranking,
                problemsSolved,
                totalProblems,
              }) => ({
                title: contest.title,
                startedAt: new Date(contest.startTime * 1000).toISOString(),
                rating,
                rank: ranking,
                problemsSolved,
                totalProblems,
              }),
            ) ?? null,
          manualFallbackRequired,
          issues,
          provenance: {
            source: "leetcode_graphql",
            endpoint,
            operationName,
            activityScope:
              "default public profile calendar returned by LeetCode",
            contestScope: "attended contests in the returned ranking history",
          },
        },
      );
      return { snapshot, manualFallbackRequired, issues };
    } catch (error) {
      issues.push(collectionIssue("profile", error));
      return missingSnapshot;
    }
  };
}
