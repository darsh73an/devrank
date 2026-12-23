import {
  collectionEvidenceIssueMessage,
  CollectionFailureCodeSchema,
  CollectionStatusSchema,
  CollectionUpstreamIssueSchema,
  FALLBACK_MODEL_VERSION,
  PlatformSchema,
  type CollectionStatus,
  type Platform,
} from "@devrank/contracts";
import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";
import { collectionPenaltyAction } from "./collectionTriggerAbuse";

const runLimit = 5_000;
const recentFailureLimit = 20;
const windowMs = 7 * 24 * 60 * 60 * 1_000;
const fetchIssueMessages = CollectionUpstreamIssueSchema.shape.reason.options
  .filter((reason) => reason !== "access_unavailable")
  .map(collectionEvidenceIssueMessage);

function readMetrics<T>(
  query: (
    tx: Prisma.TransactionClient,
    cohort: Prisma.Sql,
    bounds: { from: Date; to: Date },
  ) => Promise<T>,
) {
  const to = new Date(Date.now());
  const from = new Date(to.getTime() - windowMs);
  const cohort = Prisma.sql`
    WITH newest AS (
      SELECT "id", "status", "createdAt", "completedAt", "metadata", "errorMessage"
      FROM "CollectionRun"
      WHERE "createdAt" >= ${from} AND "createdAt" < ${to}
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT ${runLimit + 1}
    ),
    runs AS (
      SELECT * FROM newest ORDER BY "createdAt" DESC, "id" DESC LIMIT ${runLimit}
    )
  `;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '2500ms'`;
    const data = await query(tx, cohort, { from, to });
    return { from: from.toISOString(), to: to.toISOString(), data };
  });
}

type PlatformCount = { observedRuns: number; recordedFailures: number };
type FallbackCount = { observedReports: number; deterministicReports: number };
type SummaryRow = {
  truncated: boolean;
  total: number;
  byStatus: Partial<Record<CollectionStatus, number>>;
  deadLettered: number;
  adminReplays: number;
  runsWithRetryTelemetry: number;
  automaticScheduled: number;
  penaltiesApplied: number;
  feedback: FallbackCount;
  codeAnalysis: FallbackCount;
  platforms: Partial<Record<Platform, PlatformCount>>;
};

function fallbackCounts(counts: FallbackCount) {
  return {
    observedReports: counts.observedReports,
    deterministicReports: counts.observedReports
      ? counts.deterministicReports
      : null,
  };
}

export async function readOperationalMetrics(queuePrefix: string) {
  const { from, to, data } = await readMetrics(async (tx, cohort, bounds) => {
    const [summary] = await tx.$queryRaw<SummaryRow[]>`
      ${cohort},
      instrumented AS (
        SELECT "id", "metadata" #> '{pipeline,logs}' AS logs
        FROM runs
        WHERE jsonb_typeof("metadata" #> '{pipeline,logs}') = 'array'
      ),
      events AS (
        SELECT "id", event->>'step' AS step, event->>'platform' AS platform,
               event->>'message' AS message
        FROM instrumented
        CROSS JOIN LATERAL jsonb_array_elements(logs) AS event
      ),
      platform_observations AS (
        SELECT "id", platform, true AS failed
        FROM events
        WHERE step = 'evidence_partial'
          AND platform IN ('github','gitlab', 'leetcode', 'codeforces')
          AND message IN (${Prisma.join(fetchIssueMessages)})
        UNION ALL
        SELECT run."id", snapshot."platform"::text, false
        FROM instrumented run
        JOIN "PlatformSnapshot" snapshot ON snapshot."collectionRunId" = run."id"
        WHERE snapshot."collectionMethod" IN ('auto_fetched', 'hybrid')
          AND snapshot."platform" IN ('github','gitlab', 'leetcode', 'codeforces')
      ),
      platform_counts AS (
        SELECT platform, count(DISTINCT "id") AS "observedRuns",
               count(*) FILTER (WHERE failed) AS "recordedFailures"
        FROM platform_observations
        GROUP BY platform
      ),
      statuses AS (
        SELECT "status", count(*) AS count FROM runs GROUP BY "status"
      ),
      feedback AS (
        SELECT count(*) AS observed,
               count(*) FILTER (WHERE report."modelVersion" = ${FALLBACK_MODEL_VERSION}) AS deterministic
        FROM runs
        JOIN "CandidateScore" score ON score."collectionRunId" = runs."id"
        JOIN "FeedbackReport" report ON report."candidateScoreId" = score."id"
        WHERE report."modelVersion" = ${FALLBACK_MODEL_VERSION}
           OR starts_with(report."modelVersion", 'openai:')
      ),
      code_analysis AS (
        SELECT count(*) AS observed,
               count(*) FILTER (WHERE report->>'source' = 'deterministic') AS deterministic
        FROM runs
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof("metadata"->'codeAnalysisReports') = 'array'
            THEN "metadata"->'codeAnalysisReports' ELSE '[]'::jsonb END
        ) AS report
        WHERE report->>'source' IN ('deterministic', 'openai')
      )
      SELECT (SELECT count(*) > ${runLimit} FROM newest) AS truncated,
             count(*)::int AS total,
             (SELECT coalesce(jsonb_object_agg("status", count), '{}') FROM statuses) AS "byStatus",
             count(*) FILTER (
               WHERE "status" = 'failed' AND "metadata" #>> '{pipeline,queuePrefix}' = ${queuePrefix}
             )::int AS "deadLettered",
             count(*) FILTER (
               WHERE jsonb_typeof("metadata"->'retryOf') = 'string' AND "metadata"->>'retryOf' <> ''
             )::int AS "adminReplays",
             (SELECT count(*)::int FROM instrumented) AS "runsWithRetryTelemetry",
             (SELECT count(*)::int FROM events WHERE step = 'retry_scheduled') AS "automaticScheduled",
             (SELECT count(*)::int FROM "AuditLog"
              WHERE "action" = ${collectionPenaltyAction}
                AND "createdAt" >= ${bounds.from} AND "createdAt" < ${bounds.to}
             ) AS "penaltiesApplied",
             (SELECT jsonb_build_object('observedReports', observed, 'deterministicReports', deterministic)
              FROM feedback) AS feedback,
             (SELECT jsonb_build_object('observedReports', observed, 'deterministicReports', deterministic)
              FROM code_analysis) AS "codeAnalysis",
             (SELECT coalesce(jsonb_object_agg(platform, to_jsonb(platform_counts) - 'platform'), '{}')
              FROM platform_counts) AS platforms
      FROM runs
    `;
    return summary;
  });

  return {
    window: { from, to, runLimit, truncated: data.truncated },
    collectionRuns: {
      total: data.total,
      byStatus: Object.fromEntries(
        CollectionStatusSchema.options.map((status) => [
          status,
          data.byStatus[status] ?? 0,
        ]),
      ),
      deadLettered: data.deadLettered,
      retries: {
        automaticScheduled: data.runsWithRetryTelemetry
          ? data.automaticScheduled
          : null,
        runsWithRetryTelemetry: data.runsWithRetryTelemetry,
        adminReplays: data.adminReplays,
      },
    },
    collectionTriggerAbuse: { penaltiesApplied: data.penaltiesApplied },
    aiFallback: {
      feedback: fallbackCounts(data.feedback),
      codeAnalysis: fallbackCounts(data.codeAnalysis),
    },
    externalFetchFailures: Object.fromEntries(
      PlatformSchema.options.map((platform) => [
        platform,
        data.platforms[platform] ?? { observedRuns: 0, recordedFailures: null },
      ]),
    ),
  };
}

export async function readRecentFailedRuns() {
  const codes = Prisma.join(CollectionFailureCodeSchema.options);
  const upstreamReasons = Prisma.join(
    CollectionUpstreamIssueSchema.shape.reason.options,
  );
  const { from, to, data } = await readMetrics(async (tx, cohort) => {
    const rows = await tx.$queryRaw<
      {
        truncated: boolean;
        collectionRunId: string | null;
        createdAt: Date | null;
        completedAt: Date | null;
        reason: string | null;
        upstreamReason: string | null;
      }[]
    >`
      ${cohort},
      recent AS (
        SELECT "id" AS "collectionRunId", "createdAt", "completedAt",
          CASE
            WHEN "metadata" #>> '{pipeline,lastFailure,code}' IN (${codes})
              THEN "metadata" #>> '{pipeline,lastFailure,code}'
            WHEN "errorMessage" IN (${codes}) THEN "errorMessage"
          END AS reason,
          CASE
            WHEN "metadata" #>> '{pipeline,lastFailure,issue,reason}' IN (${upstreamReasons})
              THEN "metadata" #>> '{pipeline,lastFailure,issue,reason}'
          END AS "upstreamReason"
        FROM runs
        WHERE "status" = 'failed'
        ORDER BY coalesce("completedAt", "createdAt") DESC, "collectionRunId" DESC
        LIMIT ${recentFailureLimit}
      )
      SELECT bounds.truncated, recent.*
      FROM (SELECT count(*) > ${runLimit} AS truncated FROM newest) bounds
      LEFT JOIN recent ON true
      ORDER BY coalesce("completedAt", "createdAt") DESC, "collectionRunId" DESC
    `;
    return rows;
  });

  return {
    window: { from, to, runLimit, truncated: data[0].truncated },
    runs: data.flatMap((row) =>
      row.collectionRunId && row.createdAt
        ? [
            {
              collectionRunId: row.collectionRunId,
              createdAt: row.createdAt.toISOString(),
              completedAt: row.completedAt?.toISOString() ?? null,
              reason: row.reason,
              upstreamReason: row.upstreamReason,
            },
          ]
        : [],
    ),
  };
}
