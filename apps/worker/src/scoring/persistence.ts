import { randomUUID } from "node:crypto";
import {
  CandidateEvidenceSummarySchema,
  CandidateScoreSchema,
  DeploymentVerificationSchema,
  FeedbackReportSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
} from "@devrank/contracts";
import type { Prisma, PrismaClient } from "../prisma";
import { accountRevision } from "../collection/cache";
import { assessCandidate } from "./assessment";
import {
  compareCandidateScores,
  type CandidateScoreDifference,
} from "./differences";
import {
  buildDeterministicFeedback,
  buildFeedbackEvidence,
  deterministicFeedbackSchema,
  FALLBACK_MODEL_VERSION,
} from "./feedback";

async function lockConsentingCandidate(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
) {
  // Match the API's profile lock so scoring and consent withdrawal serialize.
  const [profile] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "CandidateProfile" WHERE "id" = ${candidateProfileId} FOR UPDATE
  `;
  if (!profile) throw new Error("Candidate profile not found");

  const consent = await tx.candidateConsent.findFirst({
    where: { candidateProfileId, purpose: "data_collection" },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: { granted: true },
  });
  if (!consent?.granted) throw new Error("Data collection consent is required");
}

function readSnapshot(row: { scoredAt: Date; createdAt: Date }) {
  return CandidateScoreSchema.parse({
    ...row,
    scoredAt: row.scoredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  });
}

/** Score a stored collection run once and return its immutable snapshot on retries. */
export function scoreCollectionRun(
  client: PrismaClient,
  candidateProfileId: string,
  collectionRunId: string,
  assertActive?: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  return client.$transaction(async (tx) => {
    await lockConsentingCandidate(tx, candidateProfileId);
    await assertActive?.(tx);
    const scope = { candidateProfileId, collectionRunId };
    const run = await tx.collectionRun.findFirst({
      where: { id: collectionRunId, candidateProfileId },
      select: {
        candidateProfile: {
          select: { targetRole: true, deploymentUrls: true },
        },
      },
    });
    if (!run) throw new Error("Collection run not found for candidate");

    const existing = await tx.candidateScore.findFirst({
      where: scope,
      orderBy: [{ scoredAt: "asc" }, { id: "asc" }],
    });
    if (existing) return readSnapshot(existing);

    const { targetRole: role, deploymentUrls } = run.candidateProfile;
    if (!role) throw new Error("Candidate target role is required");
    const rule = await tx.roleScoringRule.findUnique({
      where: { role, isActive: true },
    });
    if (!rule) throw new Error(`No active scoring rule for ${role}`);

    const [platformAccounts, platforms, repos, probes] = await Promise.all([
      tx.platformAccount.findMany({
        where: { candidateProfileId },
        select: {
          id: true,
          candidateProfileId: true,
          platform: true,
          handle: true,
          isVerified: true,
          manualStats: true,
          updatedAt: true,
          collectionMethod: true,
        },
      }),
      tx.platformSnapshot.findMany({
        where: scope,
        select: {
          id: true,
          candidateProfileId: true,
          collectionRunId: true,
          platform: true,
          collectionMethod: true,
          normalizedMetrics: true,
          trustWeight: true,
          fetchedAt: true,
          createdAt: true,
        },
      }),
      tx.repositoryEvidence.findMany({ where: scope }),
      tx.deploymentVerification.findMany({ where: scope }),
    ]);
    const revisions = new Map(
      platformAccounts.map((account) => [
        account.platform,
        accountRevision(account),
      ]),
    );
    function matchesAccount(
      data: Prisma.JsonValue,
      platform: (typeof platformAccounts)[number]["platform"],
    ) {
      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        !Object.hasOwn(data, "accountRevision")
      )
        return true;
      return (
        typeof data.accountRevision === "string" &&
        data.accountRevision === revisions.get(platform)
      );
    }
    const assessment = assessCandidate(
      {
        ...rule,
        createdAt: rule.createdAt.toISOString(),
        updatedAt: rule.updatedAt.toISOString(),
      },
      {
        ...scope,
        platformAccounts,
        deploymentUrls,
        platformSnapshots: platforms
          .filter((row) => matchesAccount(row.normalizedMetrics, row.platform))
          .map((row) =>
            PlatformSnapshotSummarySchema.parse({
              ...row,
              fetchedAt: row.fetchedAt.toISOString(),
              createdAt: row.createdAt.toISOString(),
            }),
          ),
        repositories: repos
          .filter((row) => matchesAccount(row.detectedSignals, "github"))
          .map((row) =>
            RepositoryEvidenceSchema.parse({
              ...row,
              lastPushedAt: row.lastPushedAt?.toISOString() ?? null,
              createdAt: row.createdAt.toISOString(),
            }),
          ),
        deployments: probes.map((row) =>
          DeploymentVerificationSchema.parse({
            ...row,
            verifiedAt: row.verifiedAt.toISOString(),
            createdAt: row.createdAt.toISOString(),
          }),
        ),
      },
    );
    const { scoringVersion, scoringRuleVersion, scoringRuleHash } =
      assessment.evidenceSummary;
    const previous = assessment.isInsufficientData
      ? []
      : await tx.candidateScore.findMany({
          where: {
            candidateProfileId,
            role,
            isInsufficientData: false,
            AND: [
              {
                evidenceSummary: {
                  path: ["scoringVersion"],
                  equals: scoringVersion,
                },
              },
              {
                evidenceSummary: {
                  path: ["scoringRuleVersion"],
                  equals: scoringRuleVersion,
                },
              },
              {
                evidenceSummary: {
                  path: ["scoringRuleHash"],
                  equals: scoringRuleHash,
                },
              },
            ],
          },
          orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
        });
    const scoredAt = new Date(
      Math.max(Date.now(), (previous[0]?.scoredAt.getTime() ?? 0) + 1),
    );
    const current = {
      ...scope,
      ...assessment,
      id: randomUUID(),
      scoredAt: scoredAt.toISOString(),
      createdAt: scoredAt.toISOString(),
    };
    let difference: CandidateScoreDifference | null = null;
    for (const row of previous) {
      const parsed = CandidateScoreSchema.safeParse({
        ...row,
        scoredAt: row.scoredAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      });
      if (parsed.success)
        difference = compareCandidateScores(current, parsed.data);
      if (difference) break;
    }

    return readSnapshot(
      await tx.candidateScore.create({
        data: {
          ...current,
          evidenceSummary: { ...assessment.evidenceSummary, difference },
        },
      }),
    );
  });
}

/** Reuse fallback feedback across equivalent candidate snapshots and attach it to this score. */
export function getCandidateFeedback(
  client: PrismaClient,
  candidateProfileId: string,
  candidateScoreId: string,
  assertActive?: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  return client.$transaction(async (tx) => {
    await lockConsentingCandidate(tx, candidateProfileId);
    await assertActive?.(tx);
    const score = await tx.candidateScore.findFirst({
      where: { id: candidateScoreId, candidateProfileId },
      select: { role: true, evidenceSummary: true, feedbackReport: true },
    });
    if (!score) throw new Error("Score not found for candidate");
    type Report = NonNullable<typeof score.feedbackReport>;
    const reportDto = (row: Report) => ({
      ...row,
      generatedAt: row.generatedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    });
    if (score.feedbackReport) {
      if (
        score.feedbackReport.candidateProfileId !== candidateProfileId ||
        score.feedbackReport.role !== score.role
      )
        throw new Error("Feedback report does not match its score");
      const attached = FeedbackReportSchema.safeParse(
        reportDto(score.feedbackReport),
      );
      if (attached.success) return attached.data;
    }
    const { feedbackEvidence, feedbackKey } =
      CandidateEvidenceSummarySchema.parse(score.evidenceSummary);
    const evidence = buildFeedbackEvidence(feedbackEvidence);
    if (typeof feedbackKey !== "string" || !/^[a-f0-9]{64}$/.test(feedbackKey))
      throw new Error("Score is missing its feedback cache key");

    const cached = await tx.feedbackReport.findFirst({
      where: {
        candidateProfileId,
        role: score.role,
        modelVersion: FALLBACK_MODEL_VERSION,
        candidateScore: {
          candidateProfileId,
          role: score.role,
          evidenceSummary: { path: ["feedbackKey"], equals: feedbackKey },
        },
      },
      orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
    });
    const parsedCache = deterministicFeedbackSchema.safeParse(cached);
    const content = parsedCache.success
      ? parsedCache.data
      : buildDeterministicFeedback(evidence);
    const report = { ...content, modelVersion: FALLBACK_MODEL_VERSION };
    return FeedbackReportSchema.parse(
      reportDto(
        await tx.feedbackReport.upsert({
          where: { candidateScoreId },
          update: report,
          create: {
            ...report,
            candidateProfileId,
            candidateScoreId,
            role: score.role,
          },
        }),
      ),
    );
  });
}
