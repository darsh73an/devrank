import { PlatformSnapshotSchema } from "@devrank/contracts";
import { describe, expect, it, vi } from "vitest";
import { createCodeforcesCollector } from "../src/collectors/codeforces";

const date = "2026-11-28T00:00:00.000Z";
const input = {
  handle: "dev",
  candidateProfileId: "candidate_1",
  collectionRunId: "run_1",
};
const profile = {
  handle: "Dev",
  rating: 1450,
  maxRating: 1590,
  rank: "specialist",
  maxRank: "expert",
  registrationTimeSeconds: 1_700_000_000,
};
const ratedContest = {
  contestId: 101,
  contestName: "Round 101",
  handle: "Dev",
  rank: 20,
  ratingUpdateTimeSeconds: 1_700_000_100,
  oldRating: 1400,
  newRating: 1450,
};
const submission = {
  id: 4,
  creationTimeSeconds: 1_700_000_140,
  problem: { contestId: 101, index: "A" },
  verdict: "OK",
};

function ok(result: unknown) {
  return Response.json({ status: "OK", result });
}

function setup(fetchHttp: typeof fetch, timeoutMs?: number) {
  let clock = Date.parse(date);
  const sleep = vi.fn(async (delayMs: number) => {
    clock += delayMs;
  });
  const collect = createCodeforcesCollector({
    fetch: fetchHttp,
    now: () => new Date(clock),
    sleep,
    timeoutMs,
    createId: () => "snapshot_1",
  });
  return { collect, sleep };
}

describe("Codeforces collector", () => {
  it("discards a malformed page before it can contribute solves", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok([profile]))
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok([submission, submission]));
    const { snapshot } = await setup(fetchHttp).collect(input);
    expect(snapshot.normalizedMetrics).toMatchObject({
      problemsSolved: null,
      submissionCount: null,
      contestsParticipated: 0,
      issues: [
        {
          stage: "submissions",
          reason: "invalid_response",
          status: 200,
          from: 1,
        },
      ],
    });
    expect(fetchHttp).toHaveBeenCalledTimes(3);
  });

  it("normalizes official API evidence and counts distinct accepted problems", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        ok([{ ...profile, email: "fixture@example.test" }]),
      )
      .mockResolvedValueOnce(ok([ratedContest]))
      .mockResolvedValueOnce(
        ok([
          submission,
          { ...submission, id: 3, source: "private source" },
          {
            ...submission,
            id: 2,
            problem: { problemsetName: "acmsguru", index: "A" },
          },
          {
            ...submission,
            id: 1,
            problem: { contestId: 101, index: "B" },
            verdict: "WRONG_ANSWER",
          },
        ]),
      );
    const { collect, sleep } = setup(fetchHttp);
    const { snapshot } = await collect(input);
    expect(PlatformSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(snapshot).toMatchObject({
      id: "snapshot_1",
      candidateProfileId: input.candidateProfileId,
      collectionRunId: input.collectionRunId,
      platform: "codeforces",
      collectionMethod: "auto_fetched",
      trustWeight: 1,
      fetchedAt: "2026-11-28T00:00:04.000Z",
      normalizedMetrics: {
        handle: "Dev",
        profileUrl: "https://codeforces.com/profile/Dev",
        contestRating: 1450,
        maxRating: 1590,
        rank: "specialist",
        contestsParticipated: 1,
        contestHistory: [{ contestId: 101, rank: 20, newRating: 1450 }],
        problemsSolved: 2,
        problemsSolvedIsLowerBound: false,
        submissionCount: 4,
        submissionHistoryComplete: true,
        acceptedSubmissionCount: 3,
        lastSubmissionAt: "2023-11-14T22:15:40.000Z",
        issues: [],
        provenance: {
          source: "codeforces_api",
          ratingEndpoint: "https://codeforces.com/api/user.rating?handle=Dev",
          submissionsEndpoint:
            "https://codeforces.com/api/user.status?handle=Dev",
        },
      },
    });
    expect(JSON.stringify(snapshot)).not.toMatch(
      /fixture@example|private source/,
    );
    expect(fetchHttp.mock.calls.map(([url]) => url)).toEqual([
      "https://codeforces.com/api/user.info?handles=dev&checkHistoricHandles=false",
      "https://codeforces.com/api/user.rating?handle=Dev",
      "https://codeforces.com/api/user.status?handle=Dev&from=1&count=500",
    ]);
    expect(
      fetchHttp.mock.calls.every(([, init]) => init?.redirect === "error"),
    ).toBe(true);
    expect(sleep.mock.calls).toEqual([[2000], [2000]]);
  });

  it("reports explicit zeros for an empty profile and null for absent ratings", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        ok([{ handle: "Dev", registrationTimeSeconds: 1_700_000_000 }]),
      )
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok([]));
    const { snapshot } = await setup(fetchHttp).collect(input);
    expect(snapshot.normalizedMetrics).toMatchObject({
      contestRating: null,
      maxRating: null,
      contestsParticipated: 0,
      contestHistory: [],
      problemsSolved: 0,
      acceptedSubmissionCount: 0,
      submissionCount: 0,
      submissionHistoryComplete: true,
      lastSubmissionAt: null,
    });
  });

  it.each([200, 400])(
    "recognizes a missing user in an HTTP %s API envelope",
    async (status) => {
      const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
        Response.json(
          {
            status: "FAILED",
            comment: "handles: User with handle dev not found",
          },
          { status },
        ),
      );
      await expect(setup(fetchHttp).collect(input)).rejects.toMatchObject({
        reason: "not_found",
        status,
      });
      expect(fetchHttp).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    () => new Response("<html>fixture</html>"),
    () => ok([{ ...profile, rating: "1450" }]),
    () => ok([{ ...profile, handle: "other" }]),
  ])("rejects malformed or mismatched profile data", async (response) => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(response());
    await expect(setup(fetchHttp).collect(input)).rejects.toMatchObject({
      reason: "invalid_response",
    });
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it.each([200, 503])(
    "honors HTTP %s body-based rate limits across requests",
    async (status) => {
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(ok([profile]))
        .mockResolvedValueOnce(
          Response.json(
            { status: "FAILED", comment: "Call limit exceeded" },
            { status },
          ),
        );
      const { collect } = setup(fetchHttp);
      const { snapshot } = await collect(input);
      expect(snapshot.normalizedMetrics).toMatchObject({
        contestRating: 1450,
        contestsParticipated: null,
        submissionCount: null,
        problemsSolved: null,
        issues: [
          {
            stage: "rating",
            reason: "rate_limited",
            status,
            retryAt: "2026-11-28T00:01:02.000Z",
          },
          { stage: "submissions", reason: "rate_limited", from: 1 },
        ],
      });
      await expect(collect(input)).rejects.toMatchObject({
        reason: "rate_limited",
      });
      expect(fetchHttp).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps validated pages as lower bounds after a later page fails", async () => {
    const page = Array.from({ length: 500 }, (_, index) => ({
      ...submission,
      id: 600 - index,
    }));
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok([profile]))
      .mockResolvedValueOnce(ok([{ ...ratedContest, handle: "someone-else" }]))
      .mockResolvedValueOnce(ok(page))
      .mockResolvedValueOnce(ok([{ id: 100 }]));
    const { snapshot } = await setup(fetchHttp).collect(input);
    expect(fetchHttp.mock.calls[3][0]).toBe(
      "https://codeforces.com/api/user.status?handle=Dev&from=501&count=500",
    );
    expect(snapshot.normalizedMetrics).toMatchObject({
      contestsParticipated: null,
      contestHistory: null,
      problemsSolved: 1,
      problemsSolvedIsLowerBound: true,
      submissionCount: 500,
      submissionHistoryComplete: false,
      issues: [
        { stage: "rating", reason: "invalid_response" },
        { stage: "submissions", from: 501, reason: "invalid_response" },
      ],
    });
  });

  it("keeps accepted submission evidence when the problem cannot be identified", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok([{ ...profile, rating: 0 }]))
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok([{ ...submission, problem: { index: "A" } }]));
    const { snapshot } = await setup(fetchHttp).collect(input);
    expect(snapshot.normalizedMetrics).toMatchObject({
      contestRating: 0,
      problemsSolved: null,
      acceptedSubmissionCount: 1,
    });
  });

  it("times out and bounds retries using the request interval and exponential backoff", async () => {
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
      const { collect, sleep } = setup(fetchHttp, 15);
      const assertion = expect(collect(input)).rejects.toMatchObject({
        reason: "timeout",
      });
      await vi.advanceTimersByTimeAsync(45);
      await assertion;
      expect(fetchHttp).toHaveBeenCalledTimes(3);
      expect(sleep.mock.calls).toEqual([[1000], [1000], [2000]]);
    } finally {
      vi.useRealTimers();
    }
  });
});
