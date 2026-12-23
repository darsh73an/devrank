import { collectGitlab } from "../collectors/gitlab";
import { hasDirectOwnership } from "@devrank/api/platform-ownership";
import {
  ManualPlatformStatsSchema,
  platformCapabilities,
  PlatformSnapshotSchema,
  RepositoryEvidenceSchema,
  type Platform,
  type PlatformSnapshot,
} from "@devrank/contracts";
import { sampleVersion, type SampleLimits } from "../code-analysis/sample";
import { createCodeforcesCollector } from "../collectors/codeforces";
import { CodingRequestError } from "../collectors/coding";
import { verifyDeployment } from "../collectors/deployment";
import {
  createGithubCollector,
  GithubRequestError,
  readGithubPlatformObservation,
} from "../collectors/github";
import { githubMetricsSchema } from "../collectors/github/schemas";
import { readRepositoryAnalysis } from "../collectors/github/repositoryAnalysisCache";
import { createLeetCodeCollector } from "../collectors/leetcode";
import type { Prisma, PrismaClient } from "../prisma";
import { accountRevision, digest, type EvidenceCache } from "./cache";
import { readCodingObservation } from "./codingCache";
import { retryable, upstreamIssueSchema, type UpstreamIssue } from "./failures";
import {
  readCollectionState,
  type RunScope,
  type createCollectionState,
} from "./state";
import { type AutoPlatform, type createCollectionTransport } from "./transport";

export type CollectionTransports = {
  gitlab?: typeof fetch;
  github?: typeof fetch;
  codeforces?: typeof fetch;
  authorizedLeetCode?: typeof fetch;
  deployment?: typeof verifyDeployment;
};

type Checkpoint = ReturnType<
  typeof readCollectionState
>["state"]["checkpoints"][string];
const maxPlatformRetryDelayMs = 5 * 60_000;
function knownIssue(error: unknown) {
  if (
    !(error instanceof CodingRequestError) &&
    !(error instanceof GithubRequestError)
  )
    throw error;
  return upstreamIssueSchema.parse({
    reason: error.reason,
    status: error.status,
    retryAt: error.retryAt?.toISOString(),
  });
}

function pickIssue(issues: unknown[]) {
  const parsed = issues.flatMap((entry) => {
    const result = upstreamIssueSchema.safeParse(entry);
    return result.success ? [result.data] : [];
  });
  const retry = parsed
    .filter(retryable)
    .sort(
      (a, b) =>
        (Date.parse(b.retryAt ?? "") || 0) - (Date.parse(a.retryAt ?? "") || 0),
    )[0];
  return retry ?? parsed[0];
}

async function saveSnapshot(
  tx: Prisma.TransactionClient,
  scope: RunScope,
  snapshot: PlatformSnapshot,
  revision: string,
  ownershipProofId?: string,
) {
  const data = {
    ...snapshot,
    ...scope,
    id: digest(scope.collectionRunId, snapshot.id),
    rawPayload: {},
    normalizedMetrics: {
      ...snapshot.normalizedMetrics,
      accountRevision: revision,
      ...(ownershipProofId && { ownershipProofId }),
    } as Prisma.InputJsonObject,
  };
  await tx.platformSnapshot.createMany({ data: [data], skipDuplicates: true });
}

export function createEvidenceCollection(options: {
  client: PrismaClient;
  scope: RunScope;
  state: ReturnType<typeof createCollectionState>;
  cache: EvidenceCache;
  transport: ReturnType<typeof createCollectionTransport>;
  transports: CollectionTransports;
  signal: AbortSignal;
  codeSampleLimits?: SampleLimits;
  checkpoints: Record<string, Checkpoint>;
  hasRetry: boolean;
  onScanStart: () => Promise<void>;
}) {
  const {
    client,
    scope,
    state,
    cache,
    transport,
    transports,
    signal,
    codeSampleLimits,
    checkpoints,
    hasRetry,
    onScanStart,
  } = options;
  const { candidateProfileId, collectionRunId } = scope;
  const retryFailures: { platform?: Platform; issue: UpstreamIssue }[] = [];
  const accountSelect = {
    id: true,
    updatedAt: true,
    platform: true,
    collectionMethod: true,
    handle: true,
    manualStats: true,
    proofSource: true,
    providerId: true,
    proofId: true,
    isVerified: true,
    verifiedAt: true,
    proofExpiresAt: true,
  } as const;
  type Account = Prisma.PlatformAccountGetPayload<{
    select: typeof accountSelect;
  }>;

  const capabilities = platformCapabilities(
    Boolean(transports.authorizedLeetCode),
  );

  function outcome(
    issue: UpstreamIssue | undefined,
    platform?: Platform,
  ): Checkpoint {
    const retry =
      !!issue &&
      retryable(issue) &&
      hasRetry &&
      (!platform ||
        !issue.retryAt ||
        Date.parse(issue.retryAt) - Date.now() <= maxPlatformRetryDelayMs);
    if (retry) retryFailures.push({ platform, issue });
    return { retry, ...(issue && { issue }) };
  }

  function shouldCollect(key: string) {
    return !Object.hasOwn(checkpoints, key) || checkpoints[key].retry;
  }

  async function collectAccount(account: Account) {
    const { platform, handle, collectionMethod, manualStats } = account;
    const revision = accountRevision(account);
    const key = `platform-${platform}-${revision}`;
    if (!shouldCollect(key)) return;
    await state.checkConsent();
    const input = { ...scope, handle };
    const ownership = hasDirectOwnership(account)
      ? (account.proofId ?? undefined)
      : undefined;
    let issues: unknown[] = [];
    let snapshot: PlatformSnapshot | null = null;
    let repositoryCollection:
      | Awaited<ReturnType<typeof collectGitlab>>
      | Awaited<ReturnType<ReturnType<typeof createGithubCollector>>>
      | undefined;
    const automatic = capabilities[platform].automaticMetrics !== "unavailable";
    let fallback =
      platform === "leetcode" &&
      !automatic &&
      collectionMethod !== "manual_entry";
    if (
      automatic &&
      (collectionMethod !== "manual_entry" || platform === "leetcode")
    ) {
      const base = { sleep: transport.wait };
      try {
        switch (platform) {
          case "gitlab":
            await onScanStart();
            repositoryCollection = await collectGitlab(
              { ...input, expectedProviderId: account.providerId },
              transport.wrap(platform, transports.gitlab),
              (repo, load) =>
                cache.remember(
                  "repository",
                  [
                    "gitlab-analysis-v1",
                    revision,
                    String(repo.repositoryId),
                    repo.repoFullName,
                    repo.defaultBranch,
                    repo.commitSha,
                    repo.treeSha,
                  ],
                  (value) => readRepositoryAnalysis(value, repo, "gitlab_rest"),
                  load,
                ),
            );
            snapshot = repositoryCollection.snapshot;
            issues = repositoryCollection.repositoryScans.flatMap(
              ({ detectedSignals }) =>
                Array.isArray(detectedSignals.issues)
                  ? detectedSignals.issues
                      .filter((i) => i.stage !== "metadata")
                      .map((i) => ({
                        reason: i.reason,
                        status: i.httpStatus,
                        retryAt: i.retryAt,
                      }))
                  : [],
            );
            break;
          case "github":
            repositoryCollection = await createGithubCollector({
              ...base,
              fetch: transport.wrap(platform, transports.github),
              deferRateLimits: true,
              revalidateProfileIdentity: Boolean(ownership),
              retries: 0,
              onScanStart,
              codeSampleLimits,
              platformCache: (load, validateHit) =>
                cache.remember(
                  "github",
                  ["github-platform-v1", revision],
                  (value) => readGithubPlatformObservation(value, handle),
                  load,
                  validateHit,
                ),
              repositoryCache: (repo, load) =>
                cache.remember(
                  "repository",
                  [
                    "github-analysis-v2",
                    revision,
                    String(repo.repositoryId),
                    repo.repoFullName,
                    repo.defaultBranch,
                    repo.commitSha,
                    repo.treeSha,
                    ...(codeSampleLimits
                      ? [sampleVersion, JSON.stringify(codeSampleLimits)]
                      : []),
                  ],
                  (value) => {
                    const scan = readRepositoryAnalysis(value, repo);
                    if (!codeSampleLimits || scan?.detectedSignals.codeSample)
                      return scan;
                  },
                  load,
                ),
            })(input);
            snapshot = repositoryCollection.snapshot;
            issues = [
              ...githubMetricsSchema.parse(snapshot.normalizedMetrics).issues,
              ...repositoryCollection.repositoryScans.flatMap(
                ({ detectedSignals }) => {
                  const issues = detectedSignals.issues;
                  return Array.isArray(issues)
                    ? issues.map((issue) => ({
                        reason: issue.reason,
                        status: issue.httpStatus,
                        retryAt: issue.retryAt,
                      }))
                    : [];
                },
              ),
            ];
            break;
          case "codeforces":
            snapshot = await cache.remember(
              platform,
              ["coding-v1", revision],
              (value) => readCodingObservation(value, scope, platform, handle),
              async () => {
                const result = await createCodeforcesCollector({
                  ...base,
                  fetch: transport.wrap(platform, transports.codeforces),
                  retries: 0,
                })(input);
                issues = result.snapshot.normalizedMetrics.issues as unknown[];
                return result.snapshot;
              },
            );
            break;
          case "leetcode": {
            async function load() {
              const result = await createLeetCodeCollector({
                ...base,
                ...(transports.authorizedLeetCode && {
                  authorizedFetch: transport.wrap(
                    "leetcode",
                    transports.authorizedLeetCode,
                  ),
                }),
              })(input);
              issues = result.issues;
              fallback = result.manualFallbackRequired;
              return result.snapshot;
            }
            snapshot = transports.authorizedLeetCode
              ? await cache.remember(
                  platform,
                  ["coding-v1", revision],
                  (value) =>
                    readCodingObservation(value, scope, platform, handle),
                  load,
                )
              : await load();
          }
        }
      } catch (error) {
        await state.checkConsent();
        issues = [knownIssue(error)];
      }
    }

    const issue = pickIssue(issues);
    if (issue?.retryAt && automatic)
      await transport.rememberLimit(
        platform as AutoPlatform,
        Date.parse(issue.retryAt),
      );
    const manual = ManualPlatformStatsSchema.safeParse(manualStats).data;
    fallback ||=
      capabilities[platform].manualFallback &&
      (!snapshot ? !manual || !!issue : !!issue);
    const savedAt = new Date().toISOString();
    const fallbackSnapshot =
      manual && capabilities[platform].manualFallback
        ? PlatformSnapshotSchema.parse({
            id: digest(collectionRunId, key),
            ...scope,
            platform,
            collectionMethod: "manual_entry",
            rawPayload: {},
            normalizedMetrics: { ...manual, handle },
            trustWeight: 0,
            fetchedAt: savedAt,
            createdAt: savedAt,
          })
        : null;

    await state.checkpoint(key, outcome(issue, platform), {
      platform,
      manualFallback: fallback,
      persist: async (tx) => {
        // The candidate lock also serializes supported account edits and unlinking.
        const current = await tx.platformAccount.findUnique({
          where: {
            candidateProfileId_platform: { candidateProfileId, platform },
          },
          select: accountSelect,
        });
        if (!current || accountRevision(current) !== revision)
          throw new Error("Platform account changed during collection");
        const observedProfile = snapshot?.rawPayload.profile;
        const providerId =
          observedProfile &&
          typeof observedProfile === "object" &&
          !Array.isArray(observedProfile) &&
          "id" in observedProfile
            ? String(observedProfile.id)
            : undefined;
        const proofId =
          ownership &&
          current.proofId === ownership &&
          hasDirectOwnership(current) &&
          snapshot &&
          current.verifiedAt &&
          Date.parse(snapshot.fetchedAt) >= current.verifiedAt.getTime() &&
          ((platform !== "github" && platform !== "gitlab") ||
            (providerId && providerId === current.providerId))
            ? ownership
            : undefined;
        if (snapshot) {
          await saveSnapshot(tx, scope, snapshot, revision, proofId);
          // Sync timestamps are observations, not account edits. Preserve the
          // revision used by cache keys and the scoring checkpoint.
          if (
            !issue &&
            snapshot.collectionMethod === "auto_fetched" &&
            (!ownership || proofId)
          ) {
            const observedAt = new Date(snapshot.fetchedAt);
            await tx.$executeRaw`UPDATE "PlatformAccount" SET "lastSyncedAt" = ${observedAt}
              WHERE id = ${current.id} AND ("lastSyncedAt" IS NULL OR "lastSyncedAt" < ${observedAt})`;
          }
        }
        if (fallbackSnapshot)
          await saveSnapshot(tx, scope, fallbackSnapshot, revision);
        if (!repositoryCollection) return;
        const repositoryOwners = new Map(
          (
            (snapshot?.rawPayload.repositories ?? []) as {
              owner: { login: string; id?: number };
              name: string;
            }[]
          ).map(({ owner, name }) => [
            `${owner.login}/${name}`.toLowerCase(),
            owner.id?.toString(),
          ]),
        );
        const repos = repositoryCollection.repositoryScans.flatMap((scan) => {
          const meta = repositoryCollection.repositories.find(
            ({ repoFullName }) => repoFullName === scan.repoFullName,
          );
          if (!meta || !scan.deduplicationKey || scan.qualityScore === null)
            return [];
          // The platform snapshot retains a null commit count for these technical-only observations.
          const evidence =
            scan.evidence ??
            RepositoryEvidenceSchema.parse({
              ...scope,
              id: digest(collectionRunId, scan.deduplicationKey),
              ...meta,
              isFork: false,
              isDuplicate: false,
              commitCount: 0,
              qualityScore: scan.qualityScore,
              detectedSignals: {
                ...scan.detectedSignals,
                commitCountIsLowerBound: true,
              },
              createdAt: scan.scannedAt,
            });
          return [
            {
              ...evidence,
              ...scope,
              // Keep each distinct retry observation available for auditing.
              id: digest(
                repositoryCollection.snapshot.id,
                scan.deduplicationKey,
              ),
              detectedSignals: {
                ...evidence.detectedSignals,
                accountRevision: revision,
                ...(proofId &&
                  repositoryOwners.get(scan.repoFullName.toLowerCase()) ===
                    current.providerId && { ownershipProofId: proofId }),
              } as Prisma.InputJsonObject,
            },
          ];
        });
        if (repos.length)
          await tx.repositoryEvidence.createMany({
            data: repos,
            skipDuplicates: true,
          });
      },
    });
  }

  return {
    retryFailures,
    async coding() {
      const accounts = await client.platformAccount.findMany({
        where: {
          candidateProfileId,
          platform: { notIn: ["github", "gitlab"] },
        },
        select: accountSelect,
        orderBy: { platform: "asc" },
      });
      for (const account of accounts) await collectAccount(account);
    },
    async repositories() {
      for (const platform of ["github", "gitlab"] as const) {
        const account = await client.platformAccount.findUnique({
          where: {
            candidateProfileId_platform: {
              candidateProfileId,
              platform,
            },
          },
          select: accountSelect,
        });
        if (account) await collectAccount(account);
      }
    },
    async deployments() {
      const { deploymentUrls } =
        await client.candidateProfile.findUniqueOrThrow({
          where: { id: candidateProfileId },
          select: { deploymentUrls: true },
        });
      for (const url of new Set(deploymentUrls)) {
        const key = `deployment-${digest(url)}`;
        if (!shouldCollect(key)) continue;
        await state.checkConsent();
        const { verification, failureReason, retryAt } = await (
          transports.deployment ?? verifyDeployment
        )({
          ...scope,
          url,
          signal,
          beforeRequest: () => state.checkConsent(),
        });
        const issue = failureReason
          ? upstreamIssueSchema.parse({
              reason: retryAt ? "rate_limited" : failureReason,
              status: verification?.httpStatus ?? undefined,
              retryAt,
            })
          : undefined;
        await state.checkpoint(key, outcome(issue), {
          persist: async (tx) => {
            if (!verification) return;
            await tx.deploymentVerification.createMany({
              data: [
                {
                  ...verification,
                  ...scope,
                  // A policy/transport failure or rate limit is unavailable evidence.
                  httpStatus:
                    failureReason &&
                    (failureReason !== "http_status" || retryAt)
                      ? null
                      : verification.httpStatus,
                },
              ],
              skipDuplicates: true,
            });
          },
        });
      }
    },
  };
}
