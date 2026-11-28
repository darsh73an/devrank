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

const api = "https://codeforces.com/api";
const pageSize = 500;
const maxPages = 20;
const timestamp = z.number().int().min(0).max(253_402_300_799);
const positiveInt = z.number().int().positive();
const rating = z.number().int();

const userSchema = z.object({
  handle: PlatformHandleSchema,
  rating: rating.optional(),
  maxRating: rating.optional(),
  rank: z.string().optional(),
  maxRank: z.string().optional(),
  registrationTimeSeconds: timestamp,
});
const ratingHistorySchema = z.array(
  z.object({
    contestId: positiveInt,
    contestName: z.string(),
    handle: PlatformHandleSchema,
    rank: positiveInt,
    ratingUpdateTimeSeconds: timestamp,
    oldRating: rating,
    newRating: rating,
  }),
);
const submissionPageSchema = z
  .array(
    z.object({
      id: positiveInt,
      creationTimeSeconds: timestamp,
      problem: z.object({
        contestId: positiveInt.optional(),
        problemsetName: z.string().min(1).optional(),
        index: z.string().min(1),
      }),
      verdict: z.string().min(1).optional(),
    }),
  )
  .max(pageSize);
type Submission = z.infer<typeof submissionPageSchema>[number];

const envelopeSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("OK"), result: z.unknown() }),
  z.object({ status: z.literal("FAILED"), comment: z.string().min(1) }),
]);

function classifyError(data: unknown) {
  const envelope = envelopeSchema.safeParse(data).data;
  if (envelope?.status !== "FAILED") return;
  if (/^call limit exceeded\b/i.test(envelope.comment)) return "rate_limited";
  if (
    /\b(?:user|handle)\b.*\b(?:not found|does not exist)\b/i.test(
      envelope.comment,
    )
  )
    return "not_found";
}

function isoTime(seconds: number) {
  return new Date(seconds * 1000).toISOString();
}

function summarizeSubmissions(
  submissions: Submission[],
  historyComplete: boolean,
) {
  const solvedProblems = new Set<string>();
  let acceptedSubmissions = 0;
  let problemsIdentified = true;
  let latestSubmission: number | undefined;
  for (const { problem, verdict, creationTimeSeconds } of submissions) {
    latestSubmission = Math.max(latestSubmission ?? 0, creationTimeSeconds);
    if (verdict !== "OK") continue;
    acceptedSubmissions++;
    const { contestId, problemsetName, index } = problem;
    if (contestId !== undefined || problemsetName !== undefined) {
      solvedProblems.add(JSON.stringify([contestId ?? problemsetName, index]));
    } else {
      problemsIdentified = false;
    }
  }
  const solvedCountComplete = historyComplete && problemsIdentified;
  return {
    submissionHistoryComplete: historyComplete,
    submissionCount:
      historyComplete || submissions.length ? submissions.length : null,
    acceptedSubmissionCount:
      historyComplete || acceptedSubmissions ? acceptedSubmissions : null,
    problemsSolved:
      solvedCountComplete || solvedProblems.size ? solvedProblems.size : null,
    problemsSolvedIsLowerBound: solvedProblems.size > 0 && !solvedCountComplete,
    lastSubmissionAt:
      latestSubmission === undefined ? null : isoTime(latestSubmission),
  };
}

export function createCodeforcesCollector(
  options: CodingCollectorOptions & { fetch?: typeof fetch } = {},
) {
  const request = createCodingClient(options.fetch ?? fetch, options, {
    intervalMs: 2_000,
    retries: 2,
    classifyError,
  });
  const createSnapshot = createCodingSnapshot("codeforces", options);

  async function get<T>(url: string, schema: z.ZodType<T>) {
    const { data, status } = await request(url, {
      headers: { accept: "application/json" },
    });
    const envelope = envelopeSchema.safeParse(data).data;
    if (envelope?.status === "FAILED")
      throw new CodingRequestError("http_error", status);
    const result = schema.safeParse(envelope?.result);
    if (!result.success)
      throw new CodingRequestError("invalid_response", status);
    return result.data;
  }

  return async function collectCodeforces(
    rawInput: z.input<typeof codingInputSchema>,
  ) {
    const input = codingInputSchema.parse(rawInput);
    const profileEndpoint = `${api}/user.info?${new URLSearchParams({
      handles: input.handle,
      checkHistoricHandles: "false",
    })}`;
    const [profile] = await get(profileEndpoint, userSchema.array().max(1));
    if (!profile) throw new CodingRequestError("not_found", 200);
    if (profile.handle.toLowerCase() !== input.handle.toLowerCase())
      throw new CodingRequestError("invalid_response", 200);

    const handleQuery = new URLSearchParams({ handle: profile.handle });
    const ratingEndpoint = `${api}/user.rating?${handleQuery}`;
    const submissionsEndpoint = `${api}/user.status?${handleQuery}`;
    const issues: (ReturnType<
      typeof collectionIssue<"rating" | "submissions">
    > & { from?: number })[] = [];
    let ratingHistory: z.infer<typeof ratingHistorySchema> | null = null;
    try {
      const history = await get(ratingEndpoint, ratingHistorySchema);
      if (
        history.some(
          ({ handle }) => handle.toLowerCase() !== profile.handle.toLowerCase(),
        )
      )
        throw new CodingRequestError("invalid_response", 200);
      ratingHistory = history;
    } catch (error) {
      issues.push(collectionIssue("rating", error));
    }

    const submissions = new Map<number, Submission>();
    let submissionHistoryComplete = false;
    for (let page = 0; page < maxPages; page++) {
      const from = page * pageSize + 1;
      try {
        const rows = await get(
          `${submissionsEndpoint}&from=${from}&count=${pageSize}`,
          submissionPageSchema,
        );
        let added = 0;
        for (const row of rows) {
          if (submissions.has(row.id)) continue;
          submissions.set(row.id, row);
          added++;
        }
        if (rows.length !== added)
          throw new CodingRequestError("invalid_response", 200);
        if (rows.length < pageSize) {
          submissionHistoryComplete = true;
          break;
        }
      } catch (error) {
        issues.push({ ...collectionIssue("submissions", error), from });
        break;
      }
    }

    const submissionRows = [...submissions.values()];
    const snapshot = createSnapshot(
      input,
      {
        profile,
        ratingHistory,
        submissions:
          submissionHistoryComplete || submissionRows.length
            ? submissionRows
            : null,
      },
      {
        handle: profile.handle,
        profileUrl: PLATFORM_METADATA.codeforces.buildProfileUrl(
          profile.handle,
        ),
        profileCreatedAt: isoTime(profile.registrationTimeSeconds),
        contestRating: profile.rating ?? null,
        maxRating: profile.maxRating ?? null,
        rank: profile.rank ?? null,
        maxRank: profile.maxRank ?? null,
        contestsParticipated: ratingHistory
          ? new Set(ratingHistory.map(({ contestId }) => contestId)).size
          : null,
        contestHistory:
          ratingHistory?.map(
            ({
              contestId,
              contestName,
              rank,
              ratingUpdateTimeSeconds,
              oldRating,
              newRating,
            }) => ({
              contestId,
              contestName,
              rank,
              ratingUpdatedAt: isoTime(ratingUpdateTimeSeconds),
              oldRating,
              newRating,
            }),
          ) ?? null,
        ...summarizeSubmissions(submissionRows, submissionHistoryComplete),
        issues,
        provenance: {
          source: "codeforces_api",
          profileEndpoint,
          ratingEndpoint,
          submissionsEndpoint,
          submissionLimit: pageSize * maxPages,
          submissionScope:
            "public submissions returned by user.status, newest first",
          contestScope: "rated contests returned by user.rating",
        },
      },
    );
    return { snapshot };
  };
}
