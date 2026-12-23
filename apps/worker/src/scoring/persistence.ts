import { hasDirectOwnership } from "@devrank/api/platform-ownership";
import { type OwnershipAttribution } from "@devrank/contracts";
import { randomUUID } from "node:crypto";
import {
  CandidateScoreSchema,
  DeploymentVerificationSchema,
  FALLBACK_MODEL_VERSION,
  FeedbackReportSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
} from "@devrank/contracts";
import type { Prisma, PrismaClient } from "../prisma";
import { accountRevision } from "../collection/cache";
import { SUPPORTED_SCORING_VERSION, type ScoringEvidence } from "./index";
import { assessCandidate } from "./assessment";
import {
  compareCandidateScores,
  type CandidateScoreDifference,
} from "./differences";
import {
  buildDeterministicFeedback,
  buildFeedbackEvidence,
  deterministicFeedbackSchema,
} from "./feedback";
import { buildFeedbackCatalog, readGroundedCache } from "./feedbackGrounding";
import type { OpenAIFeedback } from "./openAIFeedback";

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
    where: {
      candidateProfileId,
      purpose: "data_collection",
      candidateProfile: {
        user: { role: "candidate" },
        targetRole: { not: null },
      },
    },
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

    const platformAccounts = await tx.platformAccount.findMany({
      where: { candidateProfileId },
      select: {
        id: true,
        candidateProfileId: true,
        platform: true,
        handle: true,
        isVerified: true,
        proofId: true,
        proofSource: true,
        proofExpiresAt: true,
        providerId: true,
        verifiedAt: true,
        manualStats: true,
        updatedAt: true,
        collectionMethod: true,
      },
    });
    const platforms = await tx.platformSnapshot.findMany({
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
    });
    const repos = await tx.repositoryEvidence.findMany({ where: scope });
    const probes = await tx.deploymentVerification.findMany({ where: scope });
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
    const platformInputs = platforms.filter((row) =>
      matchesAccount(row.normalizedMetrics, row.platform),
    );
    function host(row: { repoUrl: string }) {
      return row.repoUrl.startsWith("https://gitlab.com/")
        ? ("gitlab" as const)
        : ("github" as const);
    }
    const repositoryInputs = repos.filter((row) =>
      matchesAccount(row.detectedSignals, host(row)),
    );
    const accounts = new Map(
      platformAccounts.map((account) => [account.platform, account]),
    );
    const bindings = new Map<
      string,
      OwnershipAttribution["bindings"][number]
    >();
    const observations = [
      ...platformInputs.map((row) => ({
        platform: row.platform,
        evidence: row.normalizedMetrics,
        fetched: row.collectionMethod === "auto_fetched",
      })),
      ...repositoryInputs.map((row) => ({
        platform: host(row),
        evidence: row.detectedSignals,
        fetched: true,
      })),
    ];
    let incomplete =
      deploymentUrls.length > 0 ||
      probes.length > 0 ||
      platformAccounts.some(({ manualStats }) => manualStats !== null);
    for (const { platform, evidence, fetched } of observations) {
      const account = accounts.get(platform);
      if (
        !fetched ||
        !account?.proofId ||
        !hasDirectOwnership(account) ||
        !evidence ||
        typeof evidence !== "object" ||
        Array.isArray(evidence) ||
        evidence.ownershipProofId !== account.proofId
      ) {
        incomplete = true;
        continue;
      }
      bindings.set(platform, {
        platform,
        accountId: account.id,
        handle: account.handle.toLowerCase(),
        proofId: account.proofId,
      });
    }
    const ownershipAttribution: OwnershipAttribution = {
      status: !incomplete && bindings.size ? "attributed" : "incomplete",
      bindings: [...bindings.values()],
    };
    const configuration = {
      ...rule,
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
    const inputs: ScoringEvidence = {
      ...scope,
      platformAccounts: platformAccounts.map((account) => ({
        ...account,
        isVerified: bindings.has(account.platform),
      })),
      deploymentUrls,
      platformSnapshots: platformInputs.map((row) =>
        PlatformSnapshotSummarySchema.parse({
          ...row,
          fetchedAt: row.fetchedAt.toISOString(),
          createdAt: row.createdAt.toISOString(),
        }),
      ),
      repositories: repositoryInputs.map((row) =>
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
    };
    const assessment = assessCandidate(configuration, inputs);
    // A proof on one observation cannot authorize siblings from the same platform.
    const supported = assessCandidate(
      configuration,
      {
        ...inputs,
        platformAccounts: platformAccounts.map((account) => ({
          ...account,
          isVerified: hasDirectOwnership(account),
        })),
        platformSnapshots: inputs.platformSnapshots?.filter(
          (row) =>
            bindings.has(row.platform) &&
            row.normalizedMetrics.ownershipProofId ===
              bindings.get(row.platform)?.proofId,
        ),
        repositories: inputs.repositories?.filter(
          (row) =>
            bindings.has(host(row)) &&
            row.detectedSignals.ownershipProofId ===
              bindings.get(host(row))?.proofId,
        ),
      },
      SUPPORTED_SCORING_VERSION,
    );
    const used = supported.evidenceSummary.feedbackEvidence.observedPlatforms;
    const supportedBindings = [...bindings.values()].filter(({ platform }) =>
      used.includes(platform),
    );
    const supportedAssessment = {
      ...supported,
      evidenceSummary: {
        ...supported.evidenceSummary,
        ownershipAttribution: {
          status: supportedBindings.length ? "attributed" : "incomplete",
          bindings: supportedBindings,
        },
      },
    };
    const { scoringVersion, scoringRuleVersion, scoringRuleHash } =
      assessment.evidenceSummary;
    const batchSize = 16;
    const earlier = (before?: { id: string; scoredAt: Date }) =>
      tx.candidateScore.findMany({
        take: batchSize,
        where: {
          candidateProfileId,
          role,
          collectionRun: { candidateProfileId, status: "done" },
          isInsufficientData: false,
          ...(before && {
            OR: [
              { scoredAt: { lt: before.scoredAt } },
              { scoredAt: before.scoredAt, id: { lt: before.id } },
            ],
          }),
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
    let previous = assessment.isInsufficientData ? [] : await earlier();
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
    while (previous.length) {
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
      if (difference || previous.length < batchSize) break;
      previous = await earlier(previous.at(-1));
    }

    return readSnapshot(
      await tx.candidateScore.create({
        data: {
          ...current,
          evidenceSummary: {
            ...assessment.evidenceSummary,
            ownershipAttribution,
            supportedAssessment,
            difference,
          },
        },
      }),
    );
  });
}

/** Reuse candidate-scoped feedback across equivalent immutable snapshots. */
export async function getCandidateFeedback(
  client: PrismaClient,
  candidateProfileId: string,
  candidateScoreId: string,
  options: {
    assertActive?: (tx: Prisma.TransactionClient) => Promise<void>;
    collectionRunId?: string;
    openAI?: OpenAIFeedback;
    signal?: AbortSignal;
  } = {},
) {
  const { assertActive, collectionRunId, openAI, signal } = options;
  async function checkAccess(tx: Prisma.TransactionClient) {
    await lockConsentingCandidate(tx, candidateProfileId);
    await assertActive?.(tx);
    signal?.throwIfAborted();
  }

  const generatedReport = await resolve(false);
  if ("report" in generatedReport) return generatedReport.report;
  // Keep the candidate row unlocked during network I/O so withdrawal can proceed.
  const generated = await openAI?.generate(
    generatedReport.catalog,
    () => client.$transaction(checkAccess),
    signal,
  );
  const persisted = await resolve(true, generated);
  if ("report" in persisted) return persisted.report;
  throw new Error("Feedback was not persisted");

  function resolve(
    persistFallback: boolean,
    generated?: Awaited<ReturnType<OpenAIFeedback["generate"]>>,
  ) {
    return client.$transaction(async (tx) => {
      await checkAccess(tx);
      const row = await tx.candidateScore.findFirst({
        where: { id: candidateScoreId, candidateProfileId, collectionRunId },
        include: { feedbackReport: true },
      });
      if (!row) throw new Error("Score not found for candidate and run");
      const score = readSnapshot(row);
      type Report = NonNullable<typeof row.feedbackReport>;
      const reportDto = (item: Report) => ({
        ...item,
        generatedAt: item.generatedAt.toISOString(),
        createdAt: item.createdAt.toISOString(),
      });
      if (
        row.feedbackReport &&
        (row.feedbackReport.candidateProfileId !== candidateProfileId ||
          row.feedbackReport.role !== score.role)
      )
        throw new Error("Feedback report does not match its score");
      const attached = row.feedbackReport
        ? FeedbackReportSchema.safeParse(reportDto(row.feedbackReport)).data
        : undefined;
      if (!openAI && attached?.modelVersion === FALLBACK_MODEL_VERSION)
        return { report: attached };

      const { feedbackEvidence, feedbackKey: storedKey } =
        score.evidenceSummary;
      const evidence = buildFeedbackEvidence(feedbackEvidence);
      if (typeof storedKey !== "string" || !/^[a-f0-9]{64}$/.test(storedKey))
        throw new Error("Score is missing its feedback cache key");
      const feedbackKey = storedKey;
      if (evidence.role !== score.role)
        throw new Error("Feedback evidence does not match its score");

      function findCached(modelVersion: string) {
        return tx.feedbackReport.findFirst({
          where: {
            candidateProfileId,
            candidateScoreId: { not: candidateScoreId },
            role: score.role,
            modelVersion,
            candidateScore: {
              candidateProfileId,
              role: score.role,
              evidenceSummary: { path: ["feedbackKey"], equals: feedbackKey },
            },
          },
          orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
        });
      }

      async function save(
        content: ReturnType<typeof buildDeterministicFeedback>,
        modelVersion: string,
      ) {
        await assertActive?.(tx);
        const report = { ...content, modelVersion };
        return {
          report: FeedbackReportSchema.parse(
            reportDto(
              await tx.feedbackReport.upsert({
                where: { candidateScoreId },
                update: { ...report, generatedAt: new Date() },
                create: {
                  ...report,
                  candidateProfileId,
                  candidateScoreId,
                  role: score.role,
                },
              }),
            ),
          ),
        };
      }

      if (openAI) {
        const catalog = buildFeedbackCatalog(evidence);
        if (
          attached?.modelVersion === openAI.modelVersion &&
          readGroundedCache(catalog, attached)
        )
          return { report: attached };
        const cached = readGroundedCache(
          catalog,
          await findCached(openAI.modelVersion),
        );
        const grounded =
          cached ?? (generated && readGroundedCache(catalog, generated));
        if (grounded) return save(grounded, openAI.modelVersion);
        if (!persistFallback && catalog.findings.length) return { catalog };
      }

      if (attached?.modelVersion === FALLBACK_MODEL_VERSION)
        return { report: attached };
      const fallback = deterministicFeedbackSchema.safeParse(
        await findCached(FALLBACK_MODEL_VERSION),
      );
      return save(
        fallback.data ?? buildDeterministicFeedback(evidence),
        FALLBACK_MODEL_VERSION,
      );
    });
  }
}
