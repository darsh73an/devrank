import { PlatformSnapshotSchema } from "@devrank/contracts";
import { describe, expect, it, vi } from "vitest";
import { createLeetCodeCollector } from "../src/collectors/leetcode";

const date = "2026-11-28T00:00:00.000Z";
const input = {
  handle: "dev",
  candidateProfileId: "candidate_1",
  collectionRunId: "run_1",
};

function solveStats(easy: number, medium: number, hard: number) {
  return {
    acSubmissionNum: [
      { difficulty: "All", count: easy + medium + hard },
      { difficulty: "Easy", count: easy },
      { difficulty: "Medium", count: medium },
      { difficulty: "Hard", count: hard },
    ],
  };
}

const profile = {
  username: "Dev",
  submitStatsGlobal: solveStats(10, 3, 0),
  userCalendar: { streak: 4, totalActiveDays: 15 },
};
const attendedContest = {
  attended: true,
  rating: 1600.25,
  ranking: 54,
  problemsSolved: 2,
  totalProblems: 4,
  contest: { title: "Weekly Contest", startTime: 1_700_000_000 },
};
const fixture = {
  matchedUser: profile,
  userContestRanking: {
    attendedContestsCount: 1,
    rating: 1560.5,
    globalRanking: 200,
  },
  userContestRankingHistory: [
    attendedContest,
    {
      ...attendedContest,
      attended: false,
      rating: 1700,
      ranking: 0,
      problemsSolved: 0,
    },
  ],
};

function collector(authorizedFetch: typeof fetch, timeoutMs?: number) {
  return createLeetCodeCollector({
    authorizedFetch,
    now: () => new Date(date),
    createId: () => "snapshot_1",
    timeoutMs,
  });
}

describe("LeetCode collector", () => {
  it("normalizes solved counts, activity, rankings and attended contests", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          ...fixture,
          matchedUser: { ...profile, email: "fixture@example.test" },
        },
      }),
    );
    const result = await collector(fetchHttp)(input);
    const snapshot = PlatformSnapshotSchema.parse(result.snapshot);
    expect(snapshot).toEqual(result.snapshot);
    expect(result).toMatchObject({ manualFallbackRequired: false, issues: [] });
    expect(snapshot).toMatchObject({
      id: "snapshot_1",
      candidateProfileId: input.candidateProfileId,
      collectionRunId: input.collectionRunId,
      platform: "leetcode",
      collectionMethod: "auto_fetched",
      fetchedAt: date,
      trustWeight: 1,
      normalizedMetrics: {
        handle: "Dev",
        profileUrl: "https://leetcode.com/u/Dev",
        problemsSolved: 13,
        easySolved: 10,
        mediumSolved: 3,
        hardSolved: 0,
        streakDays: 4,
        totalActiveDays: 15,
        contestsParticipated: 1,
        contestRating: 1560.5,
        maxRating: 1600.25,
        globalRank: 200,
        contestHistory: [
          {
            title: "Weekly Contest",
            startedAt: "2023-11-14T22:13:20.000Z",
            rating: 1600.25,
            rank: 54,
            problemsSolved: 2,
            totalProblems: 4,
          },
        ],
        manualFallbackRequired: false,
        issues: [],
        provenance: {
          source: "leetcode_graphql",
          endpoint: "https://leetcode.com/graphql/",
          operationName: "DevRankCodingEvidence",
        },
      },
    });
    expect(JSON.stringify(snapshot)).not.toContain("fixture@example");
    const [url, init] = fetchHttp.mock.calls[0];
    expect(url).toBe("https://leetcode.com/graphql/");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
    });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      operationName: "DevRankCodingEvidence",
      variables: { username: "dev" },
      query: expect.stringContaining("matchedUser(username: $username)"),
    });
  });

  it("preserves zeros for an empty profile and null ratings for an unrated one", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          matchedUser: {
            ...profile,
            submitStatsGlobal: solveStats(0, 0, 0),
            userCalendar: { streak: 0, totalActiveDays: 0 },
          },
          userContestRanking: null,
          userContestRankingHistory: [],
        },
      }),
    );
    const { snapshot, manualFallbackRequired } =
      await collector(fetchHttp)(input);
    expect(manualFallbackRequired).toBe(false);
    expect(snapshot?.normalizedMetrics).toMatchObject({
      problemsSolved: 0,
      easySolved: 0,
      mediumSolved: 0,
      hardSolved: 0,
      totalActiveDays: 0,
      streakDays: 0,
      contestRating: null,
      globalRank: null,
      maxRating: null,
      contestsParticipated: 0,
      contestHistory: [],
    });
  });

  it("preserves explicitly unavailable activity and contest data", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          matchedUser: { ...profile, userCalendar: null },
          userContestRanking: null,
          userContestRankingHistory: null,
        },
      }),
    );
    const { snapshot, manualFallbackRequired } =
      await collector(fetchHttp)(input);
    expect(manualFallbackRequired).toBe(false);
    expect(snapshot?.normalizedMetrics).toMatchObject({
      streakDays: null,
      totalActiveDays: null,
      contestsParticipated: null,
      contestHistory: null,
    });
  });

  it.each([
    {
      data: {
        matchedUser: null,
        userContestRanking: null,
        userContestRankingHistory: [],
      },
    },
    {
      data: { matchedUser: null },
      errors: [
        {
          message: "User matching query does not exist.",
          path: ["matchedUser"],
        },
      ],
    },
  ])("flags manual fallback for a missing user", async (payload) => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(payload));
    await expect(collector(fetchHttp)(input)).resolves.toEqual({
      snapshot: null,
      manualFallbackRequired: true,
      issues: [{ stage: "profile", reason: "not_found", status: 200 }],
    });
  });

  it.each([
    () => new Response("<html>unexpected</html>"),
    () => Response.json({ result: fixture }),
    () =>
      Response.json({
        data: { ...fixture, matchedUser: { ...profile, username: "other" } },
      }),
  ])(
    "flags fallback for malformed or mismatched responses",
    async (response) => {
      const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(response());
      await expect(collector(fetchHttp)(input)).resolves.toMatchObject({
        snapshot: null,
        manualFallbackRequired: true,
        issues: [{ stage: "profile", reason: "invalid_response" }],
      });
    },
  );

  it("flags a breaking GraphQL query validation error without retaining the upstream error", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        errors: [
          { message: "Cannot query field submitStatsGlobal on type User." },
        ],
      }),
    );
    await expect(collector(fetchHttp)(input)).resolves.toEqual({
      snapshot: null,
      manualFallbackRequired: true,
      issues: [{ stage: "profile", reason: "graphql_error", status: 200 }],
    });
  });

  it("retains valid fields alongside a GraphQL field error and schema drift", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          ...fixture,
          matchedUser: { ...profile, userCalendar: null },
          userContestRanking: {
            ...fixture.userContestRanking,
            rating: "1560.5",
          },
        },
        errors: [
          {
            message: "Activity unavailable",
            path: ["matchedUser", "userCalendar", "streak"],
          },
        ],
      }),
    );
    const { snapshot, manualFallbackRequired, issues } =
      await collector(fetchHttp)(input);
    expect(manualFallbackRequired).toBe(true);
    expect(PlatformSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(snapshot?.normalizedMetrics).toMatchObject({
      problemsSolved: 13,
      streakDays: null,
      contestRating: null,
      contestsParticipated: 1,
      maxRating: 1600.25,
      manualFallbackRequired: true,
      issues,
    });
    expect(issues).toEqual([
      { stage: "activity", reason: "graphql_error", status: 200 },
      { stage: "ranking", reason: "invalid_response", status: 200 },
    ]);
  });

  it("treats missing solved difficulty rows as schema drift instead of zero", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          ...fixture,
          matchedUser: {
            ...profile,
            submitStatsGlobal: {
              acSubmissionNum: [{ difficulty: "All", count: 0 }],
            },
          },
        },
      }),
    );
    const result = await collector(fetchHttp)(input);
    expect(result).toMatchObject({
      manualFallbackRequired: true,
      issues: [{ stage: "solved", reason: "invalid_response" }],
      snapshot: {
        normalizedMetrics: {
          problemsSolved: null,
          hardSolved: null,
          streakDays: 4,
        },
      },
    });
  });

  it("returns no snapshot when the account is identified but every metric is unavailable", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: {
          matchedUser: { username: "Dev", userCalendar: null },
          userContestRanking: null,
          userContestRankingHistory: null,
        },
      }),
    );
    await expect(collector(fetchHttp)(input)).resolves.toEqual({
      snapshot: null,
      manualFallbackRequired: true,
      issues: [{ stage: "solved", reason: "invalid_response", status: 200 }],
    });
  });

  it.each([401, 403])(
    "stops on HTTP %s access restrictions and flags fallback",
    async (status) => {
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, { status }));
      await expect(collector(fetchHttp)(input)).resolves.toMatchObject({
        snapshot: null,
        manualFallbackRequired: true,
        issues: [{ stage: "profile", reason: "http_error", status }],
      });
      expect(fetchHttp).toHaveBeenCalledTimes(1);
    },
  );

  it("flags fallback on rate limits and honors Retry-After for subsequent calls", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "10" } }),
      );
    const collect = collector(fetchHttp);
    const first = await collect(input);
    expect(first).toEqual({
      snapshot: null,
      manualFallbackRequired: true,
      issues: [
        {
          stage: "profile",
          reason: "rate_limited",
          status: 429,
          retryAt: "2026-11-28T00:00:10.000Z",
        },
      ],
    });
    await expect(collect(input)).resolves.toEqual(first);
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it("flags fallback when the authorized request times out", async () => {
    vi.useFakeTimers();
    try {
      const fetchHttp = vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new Error("fixture")),
              { once: true },
            );
          }),
      );
      const assertion = expect(
        collector(fetchHttp, 15)(input),
      ).resolves.toEqual({
        snapshot: null,
        manualFallbackRequired: true,
        issues: [{ stage: "profile", reason: "timeout" }],
      });
      await vi.advanceTimersByTimeAsync(15);
      await assertion;
      expect(fetchHttp).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("defaults to manual fallback when authorized access is unavailable", async () => {
    await expect(createLeetCodeCollector()(input)).resolves.toEqual({
      snapshot: null,
      manualFallbackRequired: true,
      issues: [{ stage: "profile", reason: "access_unavailable" }],
    });
  });
});
