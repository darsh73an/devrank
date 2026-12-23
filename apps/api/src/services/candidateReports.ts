import {
  assessmentEligibility,
  finalized,
  publicationOrder,
  supportedScores,
  readSupportedScores,
  requireEligibleAssessment,
} from "./assessmentEligibility";
import {
  CandidateEvidenceSummarySchema,
  CandidateReportEvidenceSchema,
  CandidateReportQuerySchema,
  CandidateReportSchema,
  CandidateScoreDifferenceSchema,
  CandidateScoreSchema,
  compareCandidateScores,
  CodeAnalysisReportSchema,
  EvidenceCoverageSchema,
  FeedbackReportSchema,
  IdSchema,
  PlatformSchema,
  OwnershipAttributionSchema,
  ReportPlatformMetricsSchema,
  GitlabProjectSummarySchema,
  ReportRepositoryProvenanceSchema,
  ReportRepositoryQualityExclusionSchema,
  ReportScoringVersionsSchema,
  RepositoryQualityFlagSchema,
  ReportScoreExplanationSchema,
  ScoreComponentItemSchema,
  ScoreHistoryItemSchema,
  type AssessmentEvidenceTrust,
  type EvidenceProvenance,
  type EvidenceStaleWarning,
} from "@devrank/contracts";
import { z } from "zod";
import { type CandidateScore, Prisma } from "../generated/prisma/client";
import { withCandidateProfile } from "./candidateProfiles";
import {
  deploymentFreshnessDays,
  observationTimestamp,
  platformFreshnessDays,
  presentFreshness,
  repositoryFreshnessDays,
} from "./evidenceFreshness";

type ReportQuery = z.infer<typeof CandidateReportQuerySchema>;
const provenanceSchema = z.object({
  githubSnapshotId: IdSchema.nullish(),
  gitlabSnapshotId: IdSchema.nullish(),
  coding: z
    .array(
      z.object({
        platform: PlatformSchema,
        source: z.enum(["fetched", "self_reported"]),
        snapshotId: IdSchema.nullish(),
      }),
    )
    .max(20)
    .default([]),
  repositoryEvidenceIds: z.array(IdSchema).max(100).default([]),
  deploymentVerificationIds: z.array(IdSchema).max(100).default([]),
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

const scanExclusions = z.object({
  repositoryScan: z.object({ exclusions: z.array(z.unknown()) }),
});

const repoDetails = z.object({
  scanStatus: z
    .enum(["complete", "partial", "empty", "unavailable"])
    .optional(),
  commitCountIsLowerBound: z.boolean().optional(),
  qualityFlags: RepositoryQualityFlagSchema.array()
    .max(5)
    .optional()
    .catch(undefined),
  provenance: ReportRepositoryProvenanceSchema.extend({
    files: ReportRepositoryProvenanceSchema.shape.files.default([]),
  }).optional(),
  codeSample: z
    .array(z.object({ path: z.string(), blobSha: z.string() }))
    .max(16)
    .optional(),
});

export function presentScore(
  score: Pick<
    CandidateScore,
    | "role"
    | "overallScore"
    | "isInsufficientData"
    | "confidenceLevel"
    | "dataTrustScore"
    | "scoredAt"
    | "evidenceSummary"
  >,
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

export async function findReportScore(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  query: ReportQuery,
) {
  let id = query.scoreId;
  if (!id) {
    const [published] = await tx.$queryRaw<{ id: string }[]>`
      SELECT score.id FROM ${supportedScores} score
      JOIN "CollectionRun" run ON run.id = score."collectionRunId" AND run."candidateProfileId" = score."candidateProfileId"
      WHERE score."candidateProfileId" = ${candidateProfileId}
        ${query.role ? Prisma.sql`AND score.role::text = ${query.role}` : Prisma.empty}
        AND ${finalized}
      ORDER BY ${publicationOrder}
    `;
    if (!published) return null;
    id = published.id;
  }
  // An explicit ID still opens the owner's private snapshot.
  return tx.candidateScore.findFirst({
    where: {
      candidateProfileId,
      collectionRun: { candidateProfileId },
      id,
      role: query.role,
    },
  });
}

function scoreNotFound() {
  return Object.assign(new Error("Score snapshot not found"), { status: 404 });
}

const emptySummary = CandidateEvidenceSummarySchema.parse({});

function presentScoreExplanation(summary: typeof emptySummary) {
  const { readyThreshold, trainableThreshold, trustCounts } =
    ReportScoreExplanationSchema.shape;
  const feedback = z
    .object({ readyThreshold: z.unknown(), dataTrust: z.unknown() })
    .safeParse(summary.feedbackEvidence).data;
  const thresholds = z
    .object({ ready: readyThreshold, trainable: trainableThreshold })
    .safeParse(summary.readinessThresholds).data;
  const trust = z
    .object({ counts: trustCounts })
    .safeParse(feedback?.dataTrust).data;
  const explanation = {
    readyThreshold:
      thresholds?.ready ??
      readyThreshold.safeParse(feedback?.readyThreshold).data,
    trainableThreshold: thresholds?.trainable,
    trustCounts: trust?.counts,
  };
  return Object.values(explanation).some((value) => value !== undefined)
    ? explanation
    : undefined;
}

type AssessmentEvidenceScore = Pick<
  CandidateScore,
  | "id"
  | "candidateProfileId"
  | "collectionRunId"
  | "evidenceSummary"
  | "componentBreakdown"
>;

function findScopedEvidence<
  T extends { id: string; candidateProfileId: string; collectionRunId: string },
>(
  rows: Map<string, T>,
  ids: readonly (string | undefined | null)[],
  score: AssessmentEvidenceScore | null,
) {
  return [...new Set(ids)]
    .flatMap((id) => {
      const row = id ? rows.get(id) : undefined;
      return row &&
        score &&
        row.candidateProfileId === score.candidateProfileId &&
        row.collectionRunId === score.collectionRunId
        ? [row]
        : [];
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

const snapshotIds = (
  provenance: z.infer<typeof provenanceSchema> | undefined,
) => [
  provenance?.githubSnapshotId,
  provenance?.gitlabSnapshotId,
  ...(provenance?.coding.map(({ snapshotId }) => snapshotId) ?? []),
];

const platformSelect = {
  id: true,
  candidateProfileId: true,
  collectionRunId: true,
  platform: true,
  collectionMethod: true,
  normalizedMetrics: true,
  fetchedAt: true,
} as const;

const repoSelect = {
  id: true,
  candidateProfileId: true,
  collectionRunId: true,
  repoFullName: true,
  commitCount: true,
  qualityScore: true,
  detectedSignals: true,
  createdAt: true,
} as const;

const deploymentSelect = {
  id: true,
  candidateProfileId: true,
  collectionRunId: true,
  url: true,
  httpStatus: true,
  hasSsl: true,
  verifiedAt: true,
  isReachable: true,
} as const;

export async function loadAssessmentEvidence(
  tx: Prisma.TransactionClient,
  scores: readonly AssessmentEvidenceScore[],
  now = Date.now(),
) {
  const entries = scores.map((score) => {
    const summary =
      CandidateEvidenceSummarySchema.safeParse(score.evidenceSummary).data ??
      emptySummary;
    return {
      score,
      summary,
      provenance: provenanceSchema.safeParse(summary.provenance).data,
    };
  });
  const runIds = [
    ...new Set(scores.map(({ collectionRunId }) => collectionRunId)),
  ];
  function ids(
    pick: (
      entry: (typeof entries)[number],
    ) => readonly (string | undefined | null)[],
  ) {
    return [
      ...new Set(entries.flatMap(pick).filter((id): id is string => !!id)),
    ];
  }
  const platforms = ids(({ provenance }) => snapshotIds(provenance));
  const repos = ids(
    ({ provenance }) => provenance?.repositoryEvidenceIds ?? [],
  );
  const deployments = ids(
    ({ provenance }) => provenance?.deploymentVerificationIds ?? [],
  );
  const scope = { collectionRunId: { in: runIds } };
  const platformRows = platforms.length
    ? await tx.platformSnapshot.findMany({
        where: { ...scope, id: { in: platforms } },
        select: platformSelect,
      })
    : [];
  const repoRows = repos.length
    ? await tx.repositoryEvidence.findMany({
        where: {
          ...scope,
          id: { in: repos },
          isFork: false,
          isDuplicate: false,
        },
        select: repoSelect,
      })
    : [];
  const deploymentRows = deployments.length
    ? await tx.deploymentVerification.findMany({
        where: { ...scope, id: { in: deployments } },
        select: deploymentSelect,
      })
    : [];
  const byId = <T extends { id: string }>(rows: T[]) =>
    new Map(rows.map((row) => [row.id, row]));
  const platformIndex = byId(platformRows);
  const repoIndex = byId(repoRows);
  const deploymentIndex = byId(deploymentRows);
  function present(
    score: AssessmentEvidenceScore | null,
    summary: z.infer<typeof CandidateEvidenceSummarySchema>,
    provenance?: z.infer<typeof provenanceSchema>,
  ) {
    const platformRows = findScopedEvidence(
      platformIndex,
      snapshotIds(provenance),
      score,
    );
    const repos = findScopedEvidence(
      repoIndex,
      provenance?.repositoryEvidenceIds ?? [],
      score,
    );
    const deployments = findScopedEvidence(
      deploymentIndex,
      provenance?.deploymentVerificationIds ?? [],
      score,
    );
    return presentEvidence(
      score,
      summary,
      provenance,
      platformRows,
      repos,
      deployments,
      now,
    );
  }

  return {
    byScore: new Map(
      entries.map(({ score, summary, provenance }) => [
        score.id,
        present(score, summary, provenance),
      ]),
    ),
    empty: () => present(null, emptySummary),
  };
}

function hasMetrics(metrics: z.infer<typeof ReportPlatformMetricsSchema>) {
  return Object.values(metrics).some((value) => typeof value === "number");
}

function presentEvidence(
  score: AssessmentEvidenceScore | null,
  summary: z.infer<typeof CandidateEvidenceSummarySchema>,
  provenance: z.infer<typeof provenanceSchema> | undefined,
  platformRows: Prisma.PlatformSnapshotGetPayload<{
    select: typeof platformSelect;
  }>[],
  repos: Prisma.RepositoryEvidenceGetPayload<{ select: typeof repoSelect }>[],
  deployments: Prisma.DeploymentVerificationGetPayload<{
    select: typeof deploymentSelect;
  }>[],
  now: number,
) {
  const coverage = coverageSchema.safeParse(summary.feedbackEvidence).data;
  const components =
    ScoreComponentItemSchema.array().safeParse(score?.componentBreakdown)
      .data ?? [];
  const componentCoverage = components.map(
    ({ key, isAvailable }) =>
      coverage?.components.find((item) => item.key === key) ?? {
        key,
        status: isAvailable ? ("observed" as const) : ("unavailable" as const),
        isLowerBound: false,
      },
  );

  const platforms = platformRows
    .filter((row) => {
      if (row.platform === "gitlab")
        return (
          row.id === provenance?.gitlabSnapshotId &&
          row.collectionMethod === "auto_fetched"
        );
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
    })
    .sort((a, b) => a.platform.localeCompare(b.platform));

  const repositories = new Map(
    repos.map(({ id, detectedSignals }) => [
      id,
      repoDetails.safeParse(detectedSignals).data,
    ]),
  );
  const repositoryHosts = platforms.filter(
    (row) => row.platform === "github" || row.platform === "gitlab",
  );
  const gitlab = repositoryHosts.find((row) => row.platform === "gitlab");
  const projects = z
    .object({
      repositories: GitlabProjectSummarySchema.extend({
        repoFullName: z.string(),
        latestCommitSha: z.string(),
      }).array(),
    })
    .safeParse(gitlab?.normalizedMetrics).data?.repositories;
  const repositoryQualityExclusions = repositoryHosts.length
    ? repositoryHosts.flatMap((row) => {
        const excluded = scanExclusions.safeParse(row.normalizedMetrics).data;
        return (
          excluded?.repositoryScan.exclusions.flatMap((entry) => {
            const exclusion =
              ReportRepositoryQualityExclusionSchema.safeParse(entry).data;
            return exclusion
              ? [
                  {
                    ...exclusion,
                    platform:
                      row.platform === "gitlab"
                        ? ("gitlab" as const)
                        : undefined,
                  },
                ]
              : [];
          }) ?? []
        );
      })
    : undefined;
  const attribution = OwnershipAttributionSchema.safeParse(
    summary.ownershipAttribution,
  ).data;
  const evidence = CandidateReportEvidenceSchema.parse({
    scoreId: score?.id ?? null,
    collectionRunId: score?.collectionRunId ?? null,
    componentCoverage,
    missingRequiredComponents: summary.missingRequiredComponents,
    missingPlatforms: coverage?.missingPlatforms ?? [],
    platformShortfall: coverage?.platformShortfall ?? null,
    repositoryShortfall: coverage?.repositoryShortfall ?? null,
    ownershipAttributionKnown: Boolean(attribution),
    verifiedOwnershipPlatforms:
      attribution?.bindings.map(({ platform }) => platform) ?? [],
    platformSnapshots: platforms.map(
      ({ id, platform, collectionMethod, normalizedMetrics, fetchedAt }) => {
        const origin =
          collectionMethod === "manual_entry"
            ? "self_reported"
            : collectionMethod === "auto_fetched"
              ? "fetched"
              : null;
        const observedMetrics = coverage?.coding.find(
          (observation) =>
            observation.platform === platform && observation.source === origin,
        );
        const metrics =
          ReportPlatformMetricsSchema.safeParse(normalizedMetrics).data ?? {};
        const available = hasMetrics(observedMetrics ?? metrics);
        const thresholdDays = platformFreshnessDays[platform];
        return {
          id,
          platform,
          collectionMethod,
          fetchedAt: observationTimestamp(fetchedAt),
          origin,
          metrics,
          evidenceTrust: {
            provenance: available ? origin : null,
            ...presentFreshness(
              fetchedAt,
              available && collectionMethod === "auto_fetched" && thresholdDays
                ? { kind: "platform", platform, thresholdDays }
                : undefined,
              now,
            ),
          },
        };
      },
    ),
    codingObservations: (coverage?.coding ?? []).map(
      ({ platform, source, ...metrics }) => {
        const id = provenance?.coding.find(
          (entry) => entry.platform === platform && entry.source === source,
        )?.snapshotId;
        return {
          platform,
          origin: source,
          snapshotId:
            id && platforms.some((snapshot) => snapshot.id === id) ? id : null,
          metrics,
          evidenceTrust: {
            provenance: hasMetrics(metrics) ? source : null,
            freshness: null,
          },
        };
      },
    ),
    repositoryQualityExclusions,
    repositoryEvidences: repos.flatMap(
      ({ id, repoFullName, qualityScore, commitCount, createdAt }) => {
        if (
          !/^[a-z\d_][a-z\d_.-]*\/[a-z\d_.-]+$/i.test(repoFullName) ||
          /\/\.{1,2}$/.test(repoFullName)
        )
          return [];
        const facts = repositories.get(id);
        const scanned = facts?.scanStatus && facts.scanStatus !== "unavailable";
        const pinned = facts?.provenance?.commitSha && facts.provenance.treeSha;

        return [
          {
            id,
            repoFullName,
            qualityScore,
            gitlabProject:
              facts?.provenance?.source === "gitlab_rest"
                ? projects?.find(
                    (project) =>
                      project.repoFullName === repoFullName &&
                      project.latestCommitSha === facts.provenance?.commitSha,
                  )
                : undefined,
            qualityFlags: facts?.qualityFlags,
            commitCount,
            repoUrl: `https://${facts?.provenance?.source === "gitlab_rest" ? "gitlab" : "github"}.com/${repoFullName}`,
            origin: "fetched",
            status: facts?.scanStatus ?? "unavailable",
            commitCountIsLowerBound: facts?.commitCountIsLowerBound ?? false,
            provenance: facts?.provenance ?? null,
            evidenceTrust: {
              provenance:
                scanned || (!facts?.scanStatus && pinned) ? "fetched" : null,
              ...presentFreshness(
                createdAt,
                scanned
                  ? {
                      kind: "repository",
                      thresholdDays: repositoryFreshnessDays,
                    }
                  : undefined,
                now,
              ),
            },
          },
        ];
      },
    ),
    deploymentVerifications: deployments.flatMap(
      ({ id, url: rawUrl, httpStatus, hasSsl, verifiedAt, isReachable }) => {
        const url = URL.parse(rawUrl);
        if (!url || !["https:", "http:"].includes(url.protocol)) return [];
        const status = httpStatus ?? 0;
        const reachable = isReachable && status >= 200 && status < 300;
        const failed = status >= 400 && status <= 599;
        return [
          {
            id,
            httpStatus,
            hasSsl,
            url: `${url.origin}${url.pathname}`,
            verifiedAt: observationTimestamp(verifiedAt),
            status: reachable
              ? "verified_reachability"
              : failed
                ? "observed_failure"
                : "unavailable",
            evidenceTrust: {
              provenance: reachable || failed ? "fetched" : null,
              ...presentFreshness(
                verifiedAt,
                reachable || failed
                  ? {
                      kind: "deployment",
                      thresholdDays: deploymentFreshnessDays,
                    }
                  : undefined,
                now,
              ),
            },
          },
        ];
      },
    ),
  });
  const snapshots = new Map(
    evidence.platformSnapshots.map((item) => [item.id, item]),
  );
  for (const observation of evidence.codingObservations) {
    const snapshot =
      observation.snapshotId && snapshots.get(observation.snapshotId);
    if (snapshot) observation.evidenceTrust = snapshot.evidenceTrust;
  }

  const observations = [
    ...evidence.platformSnapshots,
    ...evidence.codingObservations.filter(({ snapshotId }) => !snapshotId),
    ...evidence.repositoryEvidences,
    ...evidence.deploymentVerifications,
  ];
  const sources = new Set(
    observations.map(({ evidenceTrust }) => evidenceTrust?.provenance),
  );
  const staleWarnings = new Map<string, EvidenceStaleWarning>();
  for (const { evidenceTrust } of observations) {
    const warning = evidenceTrust?.staleWarning;
    if (warning) {
      const key = warning.kind === "platform" ? warning.platform : warning.kind;
      staleWarnings.set(key, warning);
    }
  }
  const expected =
    snapshotIds(provenance).filter(Boolean).length +
    (provenance?.repositoryEvidenceIds.length ?? 0) +
    (provenance?.deploymentVerificationIds.length ?? 0);
  const evidenceTrust: AssessmentEvidenceTrust = {
    freshness: staleWarnings.size
      ? "stale"
      : !observations.length ||
          observations.length < expected ||
          observations.some(({ evidenceTrust }) => !evidenceTrust?.freshness)
        ? "unknown"
        : "fresh",
    provenance: (
      ["fetched", "self_reported"] satisfies EvidenceProvenance[]
    ).filter((source) => sources.has(source)),
    hasStaleEvidence: staleWarnings.size > 0,
    ...(staleWarnings.size && { staleWarnings: [...staleWarnings.values()] }),
    hasUnavailableEvidence:
      !observations.length ||
      sources.has(null) ||
      componentCoverage.some(({ status }) => status === "unavailable"),
    hasVerifiedDeploymentReachability: evidence.deploymentVerifications.some(
      ({ status }) => status === "verified_reachability",
    ),
  };
  return {
    summary,
    evidence: { ...evidence, evidenceTrust },
    repositories,
    components,
  };
}

async function loadEvidence(
  tx: Prisma.TransactionClient,
  score: CandidateScore | null,
) {
  const result = await loadAssessmentEvidence(tx, score ? [score] : []);
  return score ? result.byScore.get(score.id)! : result.empty();
}

export function getCandidateEvidence(userId: string, query: ReportQuery) {
  return withCandidateProfile(userId, async (tx, candidate) => {
    const score = await findReportScore(tx, candidate, query);
    if (!score && query.scoreId) throw scoreNotFound();
    return (await loadEvidence(tx, score)).evidence;
  });
}

const scoringConfiguration = z.object({
  scoringVersion: z.number().int().positive(),
  scoringRuleVersion: z.number().int().positive(),
  scoringRuleHash: z.string().min(1).optional(),
});

function readComparableSnapshot(row: CandidateScore) {
  return CandidateScoreSchema.safeParse({
    ...row,
    scoredAt: row.scoredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }).data;
}

type HistoryComparison = NonNullable<
  z.infer<typeof ScoreHistoryItemSchema>["comparison"]
>;

function compareHistoryItem(
  selected: CandidateScore,
  prior: CandidateScore,
): HistoryComparison {
  if (selected.id === prior.id) return { status: "selected" };
  if (prior.isInsufficientData) return { status: "insufficient_data" };
  if (selected.isInsufficientData)
    return { status: "selected_insufficient_data" };
  if (
    !scoringConfiguration.safeParse(selected.evidenceSummary).success ||
    !scoringConfiguration.safeParse(prior.evidenceSummary).success
  )
    return { status: "unknown_configuration" };

  const currentSnapshot = readComparableSnapshot(selected);
  const priorSnapshot = readComparableSnapshot(prior);
  const difference = currentSnapshot
    ? compareCandidateScores(currentSnapshot, priorSnapshot)
    : null;
  if (!difference) return { status: "incompatible" };

  return {
    status: "comparable",
    difference: {
      ...difference,
      dataTrustScoreDelta:
        presentScore(prior).dataTrustScore === null ||
        presentScore(selected).dataTrustScore === null
          ? null
          : difference.dataTrustScoreDelta,
    },
  };
}

async function loadReportFeedback(
  tx: Prisma.TransactionClient,
  score: CandidateScore,
) {
  const feedback = await tx.feedbackReport.findFirst({
    where: {
      candidateProfileId: score.candidateProfileId,
      candidateScoreId: score.id,
      role: score.role,
    },
  });

  const feedbackReport =
    feedback &&
    FeedbackReportSchema.safeParse({
      ...feedback,
      createdAt: feedback.createdAt.toISOString(),
      generatedAt: feedback.generatedAt.toISOString(),
    }).data;
  return feedbackReport
    ? {
        ...feedbackReport,
        advisory: true as const,
        source: feedbackReport.modelVersion.startsWith("openai:")
          ? ("openai" as const)
          : feedbackReport.modelVersion.startsWith("deterministic-")
            ? ("deterministic" as const)
            : ("unknown" as const),
      }
    : null;
}

function reportScore(
  score: CandidateScore,
  {
    summary,
    evidence,
    components,
  }: Pick<
    Awaited<ReturnType<typeof loadEvidence>>,
    "summary" | "evidence" | "components"
  >,
) {
  return {
    ...presentScore(score),
    ...ReportScoringVersionsSchema.parse(summary),
    id: score.id,
    collectionRunId: score.collectionRunId,
    explanation: presentScoreExplanation(summary),
    componentBreakdown: components.map((item, index) => ({
      ...item,
      ...evidence.componentCoverage[index],
      rawScore:
        evidence.componentCoverage[index].status === "observed"
          ? item.rawScore
          : null,
    })),
    evidenceSummary: summary,
  };
}

const assessmentPdfData = CandidateReportSchema.pick({
  latestScore: true,
  evidence: true,
  feedbackReport: true,
});

export function getAssessmentPdfData(userId: string, query: ReportQuery) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const score = await findReportScore(tx, candidateProfileId, query);
    if (!score) throw scoreNotFound();
    await requireEligibleAssessment(tx, score.id);
    const [supported] = await readSupportedScores(tx, [score.id]);
    if (!supported) throw scoreNotFound();
    const evidence = await loadEvidence(tx, supported);
    return assessmentPdfData.parse({
      latestScore: reportScore(supported, evidence),
      evidence: evidence.evidence,
      feedbackReport:
        evidence.summary.scoringVersion === 3
          ? null
          : await loadReportFeedback(tx, score),
    });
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
    // Keep a newer completed private exploration reachable when publication
    // falls back to an earlier sufficient result.
    const newerPrivate =
      score && !query.scoreId
        ? await tx.candidateScore.findFirst({
            where: {
              candidateProfileId,
              role: score.role,
              collectionRun: { candidateProfileId, status: "done" },
              OR: [
                { scoredAt: { gt: score.scoredAt } },
                { scoredAt: score.scoredAt, id: { gt: score.id } },
              ],
            },
            select: { id: true },
            orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
          })
        : null;
    const history = score
      ? await tx.candidateScore.findMany({
          where: {
            candidateProfileId,
            collectionRun: { candidateProfileId, status: "done" },
            role: score.role,
            OR: [
              { scoredAt: { lt: score.scoredAt } },
              { scoredAt: score.scoredAt, id: { lte: score.id } },
            ],
          },
          orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
          take: 20,
        })
      : [];
    const historyItem = (row: CandidateScore) => ({
      id: row.id,
      ...presentScore(row),
      ...ReportScoringVersionsSchema.parse(
        CandidateEvidenceSummarySchema.safeParse(row.evidenceSummary).data ??
          {},
      ),
    });
    const historyItems = score
      ? history.map((prior) => ({
          ...historyItem(prior),
          comparison: compareHistoryItem(score, prior),
        }))
      : [];
    let comparisonBaseline = historyItems.find(
      ({ comparison }) => comparison.status === "comparable",
    );
    const latestComparison = comparisonBaseline?.comparison;
    let difference =
      latestComparison?.status === "comparable"
        ? latestComparison.difference
        : null;

    // A recorded comparison may point to an older snapshot beyond the list.
    const recorded = CandidateScoreDifferenceSchema.safeParse(
      summary.difference,
    ).data;
    if (
      score &&
      !difference &&
      recorded?.currentScoreId === score.id &&
      !history.some(({ id }) => id === recorded.priorScoreId)
    ) {
      const prior = await findReportScore(tx, candidateProfileId, {
        role: score.role,
        scoreId: recorded.priorScoreId,
      });
      const comparison = prior && compareHistoryItem(score, prior);
      if (prior && comparison?.status === "comparable") {
        difference = comparison.difference;
        comparisonBaseline = { ...historyItem(prior), comparison };
      }
    }
    const feedbackReport = score ? await loadReportFeedback(tx, score) : null;
    const run = score
      ? await tx.collectionRun.findFirst({
          where: { id: score.collectionRunId, candidateProfileId },
          select: { metadata: true },
        })
      : null;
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

    const eligibility = score
      ? await assessmentEligibility(tx, [score.id])
      : undefined;
    const [supported] =
      score && eligibility?.get(score.id) === null
        ? await readSupportedScores(tx, [score.id])
        : [];
    const supportedEvidence = supported && (await loadEvidence(tx, supported));
    return CandidateReportSchema.parse({
      newerPrivateScoreId: newerPrivate?.id,
      supportedScore:
        supported && supportedEvidence
          ? {
              ...reportScore(supported, supportedEvidence),
              freshness: supportedEvidence.evidence.evidenceTrust.freshness,
              verifiedOwnershipPlatforms:
                supportedEvidence.evidence.verifiedOwnershipPlatforms,
            }
          : null,
      assessmentWithheldReason: score ? eligibility?.get(score.id) : null,
      candidateProfileId,
      targetRole,
      latestScore:
        score && reportScore(score, { summary, evidence, components }),
      difference,
      history: historyItems,
      comparisonBaseline,
      feedbackReport,
      codeAnalysisReports: approvedReports,
      evidence,
    });
  });
}
