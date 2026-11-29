import {
  CandidateEvidenceSummarySchema,
  CandidateReportEvidenceSchema,
  CandidateReportQuerySchema,
  CandidateReportSchema,
  CandidateScoreDifferenceSchema,
  CodeAnalysisReportSchema,
  EvidenceCoverageSchema,
  FeedbackReportSchema,
  IdSchema,
  PlatformSchema,
  ReportPlatformMetricsSchema,
  ReportRepositoryProvenanceSchema,
  ScoreComponentItemSchema,
} from "@devrank/contracts";
import { z } from "zod";
import type { CandidateScore, Prisma } from "../generated/prisma/client";
import { withCandidateProfile } from "./candidateProfiles";

type ReportQuery = z.infer<typeof CandidateReportQuerySchema>;
const provenanceSchema = z.object({
  githubSnapshotId: IdSchema.nullish(),
  coding: z
    .array(
      z.object({
        platform: PlatformSchema,
        source: z.enum(["fetched", "self_reported"]),
        snapshotId: IdSchema.nullish(),
      }),
    )
    .max(20),
  repositoryEvidenceIds: z.array(IdSchema).max(100),
  deploymentVerificationIds: z.array(IdSchema).max(100),
});

const count = z.number().int().nonnegative();
export const coverageSchema = z.object({
  components: z
    .array(
      z.object({
        key: z.string(),
        status: EvidenceCoverageSchema,
        isLowerBound: z.boolean(),
      }),
    )
    .default([]),
  missingPlatforms: z.array(PlatformSchema).default([]),
  platformShortfall: count.nullish(),
  repositoryShortfall: count.nullish(),
  dataTrust: z
    .object({
      verifiedOwnershipPlatforms: z.array(PlatformSchema),
      score: z.number().min(0).max(1).nullable().optional(),
    })
    .optional(),
  coding: z
    .array(
      ReportPlatformMetricsSchema.extend({
        platform: PlatformSchema,
        source: z.enum(["fetched", "self_reported"]),
      }),
    )
    .default([]),
});

const repoDetails = z.object({
  scanStatus: z
    .enum(["complete", "partial", "empty", "unavailable"])
    .optional(),
  commitCountIsLowerBound: z.boolean().optional(),
  provenance: ReportRepositoryProvenanceSchema.optional(),
  codeSample: z
    .array(z.object({ path: z.string(), blobSha: z.string() }))
    .max(16)
    .optional(),
});

const scoreSummaryFields = {
  id: true,
  role: true,
  overallScore: true,
  isInsufficientData: true,
  confidenceLevel: true,
  dataTrustScore: true,
  scoredAt: true,
  evidenceSummary: true,
} as const satisfies Prisma.CandidateScoreSelect;

export function presentScore(
  score: Pick<CandidateScore, keyof typeof scoreSummaryFields>,
) {
  const stored = CandidateEvidenceSummarySchema.safeParse(
    score.evidenceSummary,
  ).data;
  const trust = coverageSchema.shape.dataTrust.safeParse(
    z.object({ dataTrust: z.unknown() }).safeParse(stored?.feedbackEvidence)
      .data?.dataTrust,
  ).data;
  return {
    role: score.role,
    overallScore: score.isInsufficientData ? null : score.overallScore,
    isInsufficientData: score.isInsufficientData,
    readiness: score.isInsufficientData
      ? ("Insufficient Data" as const)
      : (stored?.readiness ?? null),
    confidenceLevel: score.confidenceLevel,
    dataTrustScore: trust?.score === null ? null : score.dataTrustScore,
    scoredAt: score.scoredAt.toISOString(),
  };
}

export function findReportScore(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  query: ReportQuery,
) {
  return tx.candidateScore.findFirst({
    where: {
      candidateProfileId,
      collectionRun: { candidateProfileId },
      id: query.scoreId,
      role: query.role,
    },
    orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
  });
}

function scoreNotFound() {
  return Object.assign(new Error("Score snapshot not found"), { status: 404 });
}

async function loadEvidence(
  tx: Prisma.TransactionClient,
  score: CandidateScore | null,
) {
  const summary = CandidateEvidenceSummarySchema.parse(
    score?.evidenceSummary ?? {},
  );
  const provenance = provenanceSchema.safeParse(summary.provenance).data;
  const coverage = coverageSchema.safeParse(summary.feedbackEvidence).data;
  const components = ScoreComponentItemSchema.array().parse(
    score?.componentBreakdown ?? [],
  );
  const componentCoverage = components.map(
    ({ key, isAvailable }) =>
      coverage?.components.find((item) => item.key === key) ?? {
        key,
        status: isAvailable ? ("observed" as const) : ("unavailable" as const),
        isLowerBound: false,
      },
  );
  const scope = score && {
    candidateProfileId: score.candidateProfileId,
    collectionRunId: score.collectionRunId,
  };
  const snapshotIds = provenance
    ? [
        provenance.githubSnapshotId,
        ...provenance.coding.map(({ snapshotId }) => snapshotId),
      ].filter((id): id is string => !!id)
    : [];
  const [platformRows, repos, deployments] =
    scope && provenance
      ? await Promise.all([
          tx.platformSnapshot.findMany({
            where: { ...scope, id: { in: snapshotIds } },
            select: {
              id: true,
              platform: true,
              collectionMethod: true,
              normalizedMetrics: true,
              fetchedAt: true,
            },
            orderBy: { platform: "asc" },
          }),
          tx.repositoryEvidence.findMany({
            where: {
              ...scope,
              id: { in: provenance.repositoryEvidenceIds },
              isFork: false,
              isDuplicate: false,
            },
            select: {
              id: true,
              repoFullName: true,
              commitCount: true,
              qualityScore: true,
              detectedSignals: true,
            },
            orderBy: { id: "asc" },
          }),
          tx.deploymentVerification.findMany({
            where: {
              ...scope,
              id: { in: provenance.deploymentVerificationIds },
            },
            select: {
              id: true,
              url: true,
              httpStatus: true,
              hasSsl: true,
              verifiedAt: true,
              isReachable: true,
            },
            orderBy: { id: "asc" },
          }),
        ])
      : [[], [], []];
  const platforms = platformRows.filter((row) => {
    if (row.platform === "github")
      return (
        row.id === provenance?.githubSnapshotId &&
        row.collectionMethod === "auto_fetched"
      );
    const origin =
      row.collectionMethod === "manual_entry" ? "self_reported" : "fetched";
    return provenance?.coding.some(
      (item) =>
        item.snapshotId === row.id &&
        item.platform === row.platform &&
        item.source === origin,
    );
  });
  const knownSnapshots = new Set(platforms.map(({ id }) => id));
  const repositories = new Map(
    repos.map(({ id, detectedSignals }) => [
      id,
      repoDetails.safeParse(detectedSignals).data,
    ]),
  );
  const evidence = CandidateReportEvidenceSchema.parse({
    scoreId: score?.id ?? null,
    collectionRunId: score?.collectionRunId ?? null,
    componentCoverage,
    missingRequiredComponents: summary.missingRequiredComponents,
    missingPlatforms: coverage?.missingPlatforms ?? [],
    platformShortfall: coverage?.platformShortfall ?? null,
    repositoryShortfall: coverage?.repositoryShortfall ?? null,
    verifiedOwnershipPlatforms:
      coverage?.dataTrust?.verifiedOwnershipPlatforms ?? [],
    platformSnapshots: platforms.map(({ normalizedMetrics, ...item }) => ({
      ...item,
      fetchedAt: item.fetchedAt.toISOString(),
      origin:
        item.collectionMethod === "manual_entry" ? "self_reported" : "fetched",
      metrics:
        ReportPlatformMetricsSchema.safeParse(normalizedMetrics).data ?? {},
    })),
    codingObservations: (coverage?.coding ?? []).map(
      ({ platform, source, ...metrics }) => {
        const id = provenance?.coding.find(
          (entry) => entry.platform === platform && entry.source === source,
        )?.snapshotId;
        return {
          platform,
          origin: source,
          snapshotId: id && knownSnapshots.has(id) ? id : null,
          metrics,
        };
      },
    ),
    repositoryEvidences: repos.flatMap(
      ({ detectedSignals: _signals, ...repo }) => {
        if (
          !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo.repoFullName) ||
          /\/\.{1,2}$/.test(repo.repoFullName)
        )
          return [];
        const facts = repositories.get(repo.id);
        return [
          {
            ...repo,
            repoUrl: `https://github.com/${repo.repoFullName}`,
            origin: "fetched",
            status: facts?.scanStatus ?? "unavailable",
            commitCountIsLowerBound: facts?.commitCountIsLowerBound ?? false,
            provenance: facts?.provenance ?? null,
          },
        ];
      },
    ),
    deploymentVerifications: deployments.flatMap(
      ({ isReachable, ...value }) => {
        const url = URL.parse(value.url);
        if (!url || !["https:", "http:"].includes(url.protocol)) return [];
        const status = value.httpStatus ?? 0;
        return [
          {
            ...value,
            url: `${url.origin}${url.pathname}`,
            verifiedAt: value.verifiedAt.toISOString(),
            status:
              isReachable && status >= 200 && status < 300
                ? "verified_reachability"
                : status >= 400 && status <= 599
                  ? "observed_failure"
                  : "unavailable",
          },
        ];
      },
    ),
  });
  return { summary, evidence, repositories, components };
}

export function getCandidateEvidence(userId: string, query: ReportQuery) {
  return withCandidateProfile(userId, async (tx, candidate) => {
    const score = await findReportScore(tx, candidate, query);
    if (!score && query.scoreId) throw scoreNotFound();
    return (await loadEvidence(tx, score)).evidence;
  });
}

export function getCandidateReport(userId: string, query: ReportQuery) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const score = await findReportScore(tx, candidateProfileId, query);
    if (!score && query.scoreId) throw scoreNotFound();
    const { summary, evidence, repositories, components } = await loadEvidence(
      tx,
      score,
    );
    const { targetRole } = await tx.candidateProfile.findUniqueOrThrow({
      where: { id: candidateProfileId },
      select: { targetRole: true },
    });
    const role = score?.role ?? query.role ?? targetRole;
    const history = role
      ? await tx.candidateScore.findMany({
          where: {
            candidateProfileId,
            collectionRun: { candidateProfileId },
            role,
          },
          orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
          select: scoreSummaryFields,
          take: 20,
        })
      : [];
    const rawDifference = CandidateScoreDifferenceSchema.safeParse(
      summary.difference,
    ).data;
    let difference = null;
    if (
      score &&
      !score.isInsufficientData &&
      rawDifference?.currentScoreId === score.id
    ) {
      const prior = await tx.candidateScore.findFirst({
        where: {
          candidateProfileId,
          collectionRun: { candidateProfileId },
          id: rawDifference.priorScoreId,
          role: score.role,
          isInsufficientData: false,
          scoredAt: { lt: score.scoredAt },
          collectionRunId: { not: score.collectionRunId },
        },
        select: scoreSummaryFields,
      });
      if (prior) {
        difference = {
          ...rawDifference,
          dataTrustScoreDelta:
            presentScore(prior).dataTrustScore === null ||
            presentScore(score).dataTrustScore === null
              ? null
              : rawDifference.dataTrustScoreDelta,
        };
      }
    }
    const [feedback, run] = score
      ? await Promise.all([
          tx.feedbackReport.findFirst({
            where: {
              candidateProfileId,
              candidateScoreId: score.id,
              role: score.role,
            },
          }),
          tx.collectionRun.findFirst({
            where: { id: score.collectionRunId, candidateProfileId },
            select: { metadata: true },
          }),
        ])
      : [null, null];
    const feedbackReport =
      feedback &&
      FeedbackReportSchema.safeParse({
        ...feedback,
        createdAt: feedback.createdAt.toISOString(),
        generatedAt: feedback.generatedAt.toISOString(),
      }).data;
    const reports =
      z
        .object({ codeAnalysisReports: z.array(z.unknown()).max(10) })
        .safeParse(run?.metadata).data?.codeAnalysisReports ?? [];
    const approvedReports = reports.flatMap((entry) => {
      const report = CodeAnalysisReportSchema.safeParse(entry).data;
      if (!report) return [];
      const source = repositories.get(report.repositoryEvidenceId);
      if (
        source?.provenance?.commitSha !== report.commitSha ||
        source.provenance?.treeSha !== report.treeSha ||
        source.codeSample?.length !== report.filesAnalyzed ||
        !report.findings.every(({ file }) =>
          source.codeSample?.some(
            ({ path, blobSha }) =>
              path === file.path && blobSha === file.blobSha,
          ),
        )
      )
        return [];
      return [{ ...report, advisory: true }];
    });

    return CandidateReportSchema.parse({
      candidateProfileId,
      targetRole,
      latestScore: score && {
        ...presentScore(score),
        id: score.id,
        collectionRunId: score.collectionRunId,
        componentBreakdown: components.map((item, index) => ({
          ...item,
          ...evidence.componentCoverage[index],
          rawScore:
            evidence.componentCoverage[index].status === "observed"
              ? item.rawScore
              : null,
        })),
        evidenceSummary: summary,
      },
      difference,
      history: history.map((item) => ({ id: item.id, ...presentScore(item) })),
      feedbackReport: feedbackReport
        ? {
            ...feedbackReport,
            advisory: true,
            source: feedbackReport.modelVersion.startsWith("openai:")
              ? "openai"
              : feedbackReport.modelVersion.startsWith("deterministic-")
                ? "deterministic"
                : "unknown",
          }
        : null,
      codeAnalysisReports: approvedReports,
      evidence,
    });
  });
}
