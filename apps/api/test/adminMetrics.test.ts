import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AdminOperationalMetricsSchema,
  AdminRecentFailedRunsSchema,
  ApiSuccessResponseSchema,
  collectionEvidenceIssueMessage,
  FALLBACK_MODEL_VERSION,
} from "@devrank/contracts";
import { pendingCollectionPipeline } from "../src/collection";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createAdminRouter } from "../src/routes/admin";
import { createCollectionService } from "../src/services/collection";
import { collectionPenaltyAction } from "../src/services/collectionTriggerAbuse";

const prefix = `b1-${randomUUID()}`;
const queuePrefix = `${prefix}-queue`;
const secret =
  "postgresql://private-user:private-password@localhost/private-db";
const day = 24 * 60 * 60 * 1_000;
// An isolated historical window avoids counting runs created by parallel suites.
const asOf = Date.UTC(2000, 0, 8);
const date = (daysAgo: number) => new Date(asOf - daysAgo * day);
const summaryPath = "/api/v1/admin/metrics";
const recentPath = `${summaryPath}/failed-runs`;
const summaryResponse = ApiSuccessResponseSchema(AdminOperationalMetricsSchema);
const recentResponse = ApiSuccessResponseSchema(AdminRecentFailedRunsSchema);

const collection = createCollectionService({ queuePrefix });
const auth = createRequireAuth({
  resolveToken: async (role) => ({
    userId: `${prefix}-${role}`,
    email: null,
    name: null,
  }),
});
const app = express();
app.use(requestId);
app.use("/api/v1/admin", createAdminRouter(auth, collection));
app.use(errorHandler);

const get = (path: string, role = "admin") =>
  request(app)
    .get(path)
    .set("Authorization", `Bearer ${role}`)
    .set("X-Request-Id", "admin-metrics-test");

async function inWindow<T>(task: () => Promise<T>) {
  const clock = vi.spyOn(Date, "now").mockReturnValue(asOf);
  try {
    return await task();
  } finally {
    clock.mockRestore();
  }
}

let candidateProfileId: string;
beforeAll(async () => {
  await prisma.user.createMany({
    data: [
      { clerkUserId: `${prefix}-admin`, role: "admin" },
      { clerkUserId: `${prefix}-incomplete`, role: "candidate" },
    ],
  });
  await prisma.user.create({
    data: {
      clerkUserId: `${prefix}-recruiter`,
      role: "recruiter",
      recruiterProfile: { create: {} },
    },
  });
  const candidate = await prisma.candidateProfile.create({
    data: { user: { create: { clerkUserId: `${prefix}-candidate` } } },
  });
  candidateProfileId = candidate.id;
});

afterAll(async () => {
  try {
    await prisma.auditLog.deleteMany({
      where: { entityId: candidateProfileId, action: collectionPenaltyAction },
    });
    await prisma.user.deleteMany({
      where: { clerkUserId: { startsWith: prefix } },
    });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
});

describe("admin operational metrics", () => {
  it.each([summaryPath, recentPath])(
    "enforces authentication and admin role on %s",
    async (path) => {
      expect((await request(app).get(path)).status).toBe(401);
      for (const role of ["candidate", "recruiter", "incomplete"]) {
        const response = await get(path, role);
        expect(response.status).toBe(403);
        expect(response.body).not.toHaveProperty("data");
      }
    },
  );

  it("returns measured zero and unavailable telemetry in an empty window", async () => {
    await inWindow(async () => {
      const response = await get(summaryPath);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("private, no-store");
      const { data, requestId } = summaryResponse.parse(response.body);
      expect(requestId).toBe("admin-metrics-test");
      expect(data.window).toEqual({
        from: date(7).toISOString(),
        to: date(0).toISOString(),
        runLimit: 5_000,
        truncated: false,
      });
      expect(data.collectionRuns).toEqual({
        total: 0,
        byStatus: {
          pending: 0,
          collecting: 0,
          scanning: 0,
          scoring: 0,
          generating_feedback: 0,
          done: 0,
          failed: 0,
        },
        deadLettered: 0,
        retries: {
          automaticScheduled: null,
          runsWithRetryTelemetry: 0,
          adminReplays: 0,
        },
      });
      expect(data.aiFallback.feedback).toEqual({
        observedReports: 0,
        deterministicReports: null,
      });
      expect(data.collectionTriggerAbuse).toEqual({ penaltiesApplied: 0 });
      expect(data.externalFetchFailures.github).toEqual({
        observedRuns: 0,
        recordedFailures: null,
      });
      const recent = await get(recentPath);
      expect(recent.status).toBe(200);
      expect(recent.headers["cache-control"]).toBe("private, no-store");
      expect(recentResponse.parse(recent.body).data.runs).toEqual([]);
    });
  });

  it("aggregates persisted telemetry and returns only safe recent failure fields", async () => {
    const makeId = (suffix: string) => `${prefix}-${suffix}`;
    const createdAt = date(7);
    const step = (step: string, platform: string, message = secret) => ({
      step,
      platform,
      message,
      timestamp: createdAt.toISOString(),
      status: "collecting",
    });
    const pipeline = pendingCollectionPipeline(queuePrefix, createdAt);
    await prisma.auditLog.createMany({
      data: [date(7), date(1), date(0), new Date(date(7).getTime() - 1)].map(
        (timestamp) => ({
          action: collectionPenaltyAction,
          entityType: "CandidateProfile",
          entityId: candidateProfileId,
          createdAt: timestamp,
          metadata: { secret },
        }),
      ),
    });
    await prisma.collectionRun.createMany({
      data: [
        {
          id: makeId("failed"),
          candidateProfileId,
          status: "failed",
          createdAt,
          completedAt: date(1),
          triggeredBy: secret,
          errorMessage: secret,
          metadata: {
            pipeline: {
              ...pipeline,
              lastFailure: {
                code: "upstream_retry",
                issue: { reason: "timeout", rawResponse: secret },
                stack: secret,
              },
            },
          },
        },
        {
          id: makeId("replayed"),
          candidateProfileId,
          status: "done",
          createdAt,
          metadata: {
            retryOf: makeId("failed"),
            pipeline: {
              ...pipeline,
              logs: [
                ...pipeline.logs,
                step(
                  "evidence_partial",
                  "github",
                  "Evidence incomplete (timeout).",
                ),
                step("retry_scheduled", "github"),
                step(
                  "evidence_partial",
                  "github",
                  "Evidence incomplete (http_error).",
                ),
                step("retry_scheduled", "github"),
                step("evidence_saved", "github"),
                step(
                  "evidence_partial",
                  "leetcode",
                  "Evidence incomplete (access_unavailable).",
                ),
                step("evidence_partial", "codeforces", secret),
                step(
                  "evidence_partial",
                  "leetcode",
                  collectionEvidenceIssueMessage("invalid_response"),
                ),
                step(
                  "evidence_partial",
                  "leetcode",
                  collectionEvidenceIssueMessage("rate_limited"),
                ),
                step(
                  "evidence_partial",
                  "private-platform",
                  "Evidence incomplete (timeout).",
                ),
              ],
            },
            codeAnalysisReports: [
              { source: "openai", findings: [secret], modelVersion: secret },
              { source: "deterministic", findings: [secret] },
              { source: secret },
            ],
          },
        },
        {
          id: makeId("legacy"),
          candidateProfileId,
          status: "failed",
          createdAt: date(2),
          errorMessage: "stalled",
          metadata: {
            pipeline: { logs: "malformed" },
            codeAnalysisReports: {},
          },
        },
        {
          id: makeId("unknown"),
          candidateProfileId,
          status: "failed",
          createdAt: date(3),
          errorMessage: secret,
          metadata: {
            pipeline: {
              queuePrefix: "other-queue",
              lastFailure: { code: secret, issue: { reason: secret } },
            },
          },
        },
        {
          id: makeId("too-old"),
          candidateProfileId,
          status: "failed",
          createdAt: new Date(createdAt.getTime() - 1),
        },
        {
          id: makeId("at-end"),
          candidateProfileId,
          status: "pending",
          createdAt: date(0),
        },
      ],
    });
    await prisma.platformSnapshot.createMany({
      data: (
        [
          { platform: "github", collectionMethod: "auto_fetched" },
          { platform: "codeforces", collectionMethod: "auto_fetched" },
          { platform: "leetcode", collectionMethod: "manual_entry" },
        ] as const
      ).map((observation) => ({
        ...observation,
        candidateProfileId,
        collectionRunId: makeId("replayed"),
        rawPayload: { secret },
        normalizedMetrics: {},
        trustWeight: 1,
      })),
    });
    for (const [role, modelVersion] of [
      ["sde", FALLBACK_MODEL_VERSION],
      ["backend", "openai:model:prompt-v1:schema-v1"],
      ["frontend", "old-unclassified-model"],
    ] as const) {
      await prisma.candidateScore.create({
        data: {
          role,
          candidateProfileId,
          collectionRunId: makeId("replayed"),
          overallScore: 0,
          confidenceLevel: "low",
          dataTrustScore: 0,
          isInsufficientData: true,
          componentBreakdown: {},
          evidenceSummary: { secret },
          feedbackReport: {
            create: {
              role,
              candidateProfileId,
              modelVersion,
              summary: secret,
              strengths: [],
              gaps: [],
              actionPlan: [],
              groundingCitations: [],
            },
          },
        },
      });
    }
    await inWindow(async () => {
      const response = await get(summaryPath);
      expect(response.status).toBe(200);
      expect(response.text).not.toContain("private");
      expect(response.text).not.toContain(candidateProfileId);
      const { data } = summaryResponse.parse(response.body);
      expect(data.collectionRuns).toEqual({
        total: 4,
        byStatus: {
          pending: 0,
          collecting: 0,
          scanning: 0,
          scoring: 0,
          generating_feedback: 0,
          done: 1,
          failed: 3,
        },
        deadLettered: 1,
        retries: {
          automaticScheduled: 2,
          runsWithRetryTelemetry: 2,
          adminReplays: 1,
        },
      });
      expect(data.aiFallback).toEqual({
        feedback: { observedReports: 2, deterministicReports: 1 },
        codeAnalysis: { observedReports: 2, deterministicReports: 1 },
      });
      expect(data.collectionTriggerAbuse).toEqual({ penaltiesApplied: 2 });
      expect(data.externalFetchFailures).toEqual({
        gitlab: { observedRuns: 0, recordedFailures: null },
        hackerrank: { observedRuns: 0, recordedFailures: null },
        github: { observedRuns: 1, recordedFailures: 2 },
        codeforces: { observedRuns: 1, recordedFailures: 0 },
        leetcode: { observedRuns: 1, recordedFailures: 2 },
        codewars: { observedRuns: 0, recordedFailures: null },
        atcoder: { observedRuns: 0, recordedFailures: null },
        codechef: { observedRuns: 0, recordedFailures: null },
        gfg: { observedRuns: 0, recordedFailures: null },
      });

      const recent = await get(recentPath);
      expect(recent.status).toBe(200);
      expect(recent.text).not.toContain("private");
      expect(recent.text).not.toContain(candidateProfileId);
      const result = recentResponse.parse(recent.body);
      expect(result.data.window).toEqual(data.window);
      expect(result.data.runs).toEqual([
        {
          collectionRunId: makeId("failed"),
          reason: "upstream_retry",
          upstreamReason: "timeout",
          createdAt: date(7).toISOString(),
          completedAt: date(1).toISOString(),
        },
        {
          collectionRunId: makeId("legacy"),
          reason: "stalled",
          upstreamReason: null,
          createdAt: date(2).toISOString(),
          completedAt: null,
        },
        {
          collectionRunId: makeId("unknown"),
          reason: null,
          upstreamReason: null,
          createdAt: date(3).toISOString(),
          completedAt: null,
        },
      ]);
    });
  });

  it("caps the cohort and recent failures even when a larger limit is requested", async () => {
    await prisma.$executeRaw`
      INSERT INTO "CollectionRun" ("id", "candidateProfileId", "status", "createdAt", "updatedAt")
      SELECT ${`${prefix}-cap-`} || lpad(number::text, 4, '0'), ${candidateProfileId},
             'failed', ${date(1)}, ${date(1)}
      FROM generate_series(1, 5001) number
    `;
    await inWindow(async () => {
      const summary = await get(summaryPath);
      expect(summary.status).toBe(200);
      const metrics = summaryResponse.parse(summary.body).data;
      expect(metrics.window.truncated).toBe(true);
      expect(metrics.collectionRuns.total).toBe(5_000);
      expect(metrics.collectionRuns.byStatus.failed).toBe(5_000);
      const recent = await get(`${recentPath}?limit=9999`);
      expect(recent.status).toBe(200);
      const { data } = recentResponse.parse(recent.body);
      expect(data.window.truncated).toBe(true);
      expect(data.runs.map((run) => run.collectionRunId)).toEqual(
        Array.from(
          { length: 20 },
          (_, index) => `${prefix}-cap-${5001 - index}`,
        ),
      );
    });
  });

  it("returns a generic error when a metrics source throws a sensitive error", async () => {
    const query = vi
      .spyOn(collection, "operationalMetrics")
      .mockRejectedValueOnce(Object.assign(new Error(secret), { status: 502 }));
    try {
      const response = await get(summaryPath);
      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred",
          requestId: "admin-metrics-test",
        },
      });
    } finally {
      query.mockRestore();
    }
  });
});
