import {
  ManualPlatformStatsSchema,
  PlatformSchema,
  type DeploymentVerification,
  type Platform,
  type PlatformAccount,
  type PlatformSnapshotSummary,
  type RepositoryEvidence,
} from "@devrank/contracts";
import { z } from "zod";
import type { DeploymentVerificationResult } from "../collectors/deployment";
import type { createGithubCollector } from "../collectors/github";
import { gitlabMetricsSchema } from "../collectors/gitlab";
import { githubMetricsSchema } from "../collectors/github/schemas";

type GithubCollection = Awaited<
  ReturnType<ReturnType<typeof createGithubCollector>>
>;
type Run = Pick<
  PlatformSnapshotSummary,
  "candidateProfileId" | "collectionRunId"
>;
type Account = Pick<
  PlatformAccount,
  "candidateProfileId" | "platform" | "handle" | "isVerified"
> & { id?: string; manualStats: unknown };

export type ScoringEvidence = Run & {
  platformAccounts?: readonly Account[];
  platformSnapshots?: readonly PlatformSnapshotSummary[];
  github?: Pick<GithubCollection, "snapshot" | "repositoryScans">;
  repositories?: readonly RepositoryEvidence[];
  deploymentUrls?: readonly string[];
  deployments?: readonly (
    DeploymentVerification | DeploymentVerificationResult
  )[];
};

export function isFromRun(evidence: Run, run: Run) {
  return (
    evidence.candidateProfileId === run.candidateProfileId &&
    evidence.collectionRunId === run.collectionRunId
  );
}

export function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

const codingPlatforms = PlatformSchema.options.filter(
  (platform) => platform !== "github" && platform !== "gitlab",
);
const autoSources = {
  leetcode: "leetcode_graphql",
  codeforces: "codeforces_api",
};
const count = z.number().int().nonnegative().nullish();
const fetchedCodingMetrics = z.object({
  problemsSolved: count,
  problemsSolvedIsLowerBound: z.boolean().optional(),
  easySolved: count,
  mediumSolved: count,
  hardSolved: count,
  contestsParticipated: count,
  contestRating: z.number().finite().nullish(),
  manualFallbackRequired: z.boolean().optional(),
  issues: z.array(z.unknown()).optional(),
});

type CodingMetrics = z.infer<typeof fetchedCodingMetrics>;
type CodingObservation = {
  platform: Exclude<Platform, "github">;
  metrics: CodingMetrics;
  source: "fetched" | "self_reported";
  snapshotId?: string;
  accountId?: string;
};

export function preparePlatforms(evidence: ScoringEvidence) {
  const accounts = new Map(
    evidence.platformAccounts
      ?.filter(
        (account) => account.candidateProfileId === evidence.candidateProfileId,
      )
      .map((account) => [account.platform, account]),
  );
  const snapshots = [...(evidence.platformSnapshots ?? [])];
  if (evidence.github) snapshots.push(evidence.github.snapshot);
  const current = snapshots
    .filter((snapshot) => {
      if (!isFromRun(snapshot, evidence)) return false;
      const account = accounts.get(snapshot.platform);
      const handle = snapshot.normalizedMetrics.handle;
      if (!account) return true;
      if (handle === undefined && snapshot.collectionMethod === "manual_entry")
        return true;
      return (
        typeof handle === "string" &&
        handle.toLowerCase() === account.handle.toLowerCase()
      );
    })
    .sort(
      (a, b) =>
        Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt) ||
        compareText(a.id, b.id),
    );

  const coding: CodingObservation[] = [];
  let codingUnavailable = false;
  for (const platform of codingPlatforms) {
    const account = accounts.get(platform);
    const fetched = current.find(
      (s) => s.platform === platform && s.collectionMethod === "auto_fetched",
    );
    if ((platform === "leetcode" || platform === "codeforces") && fetched) {
      const source = z.object({ source: z.literal(autoSources[platform]) });
      const metrics = fetchedCodingMetrics.safeParse(
        fetched.normalizedMetrics,
      ).data;
      if (
        metrics &&
        source.safeParse(fetched.normalizedMetrics.provenance).success &&
        (metrics.problemsSolved != null ||
          metrics.contestsParticipated != null ||
          metrics.contestRating != null)
      ) {
        coding.push({
          platform,
          metrics,
          source: "fetched",
          snapshotId: fetched.id,
        });
        continue;
      }
    }
    const manual = current.find(
      (s) => s.platform === platform && s.collectionMethod === "manual_entry",
    );
    const manualStats = ManualPlatformStatsSchema.safeParse(
      manual?.normalizedMetrics ?? account?.manualStats,
    ).data;
    if (manualStats) {
      coding.push({
        platform,
        metrics: manualStats,
        source: "self_reported",
        snapshotId: manual?.id,
        accountId: manual ? undefined : account?.id,
      });
    } else if (
      account ||
      snapshots.some((s) => s.platform === platform && isFromRun(s, evidence))
    ) {
      codingUnavailable = true;
    }
  }

  const gitlabSnapshot = current.find(
    (s) => s.platform === "gitlab" && s.collectionMethod === "auto_fetched",
  );
  const githubSnapshot = current.find(
    (s) => s.platform === "github" && s.collectionMethod === "auto_fetched",
  );
  return {
    coding,
    codingUnavailable,
    platformsLinked: accounts.size,
    gitlabSnapshot,
    gitlabMetrics: gitlabMetricsSchema.safeParse(
      gitlabSnapshot?.normalizedMetrics,
    ).data,
    gitlabExpected: accounts.has("gitlab") || !!gitlabSnapshot,
    githubSnapshot,
    githubMetrics: githubMetricsSchema.safeParse(
      githubSnapshot?.normalizedMetrics,
    ).data,
    githubExpected:
      accounts.has("github") ||
      snapshots.some((s) => s.platform === "github" && isFromRun(s, evidence)),
    githubHandle: accounts.get("github")?.handle.toLowerCase(),
    verifiedOwnershipPlatforms: PlatformSchema.options.filter(
      (platform) => accounts.get(platform)?.isVerified,
    ),
  };
}

function deploymentKey(value: string) {
  const url = URL.parse(value);
  return url
    ? `${url.host.toLowerCase().replace(/\.$/, "")}${url.pathname.replace(/\/+$/, "")}`
    : value;
}

export function prepareDeployments(evidence: ScoringEvidence) {
  const latest = new Map<
    string,
    { verification: DeploymentVerification; observesFailure: boolean }
  >();
  let score = 0;
  let observed = false;
  let unavailable = false;
  for (const attempt of evidence.deployments ?? []) {
    const verification =
      "verification" in attempt ? attempt.verification : attempt;
    if (!verification) {
      unavailable = true;
      continue;
    }
    if (!isFromRun(verification, evidence)) continue;
    const observesFailure =
      !("failureReason" in attempt) || attempt.failureReason === "http_status";
    const key = deploymentKey(verification.url);
    const previous = latest.get(key);
    const age =
      previous &&
      Date.parse(verification.verifiedAt) -
        Date.parse(previous.verification.verifiedAt);
    if (
      !previous ||
      (age ?? 0) > 0 ||
      (age === 0 && verification.id < previous.verification.id)
    ) {
      latest.set(key, { verification, observesFailure });
    } else if (previous.verification.id === verification.id) {
      // Prefer the collector's explicit failure result over the stored HTTP status alone.
      previous.observesFailure &&= observesFailure;
    }
  }
  const attempts = [];
  for (const [endpoint, { verification, observesFailure }] of latest) {
    const status = verification.httpStatus ?? 0;
    const reachable = verification.isReachable && status >= 200 && status < 300;
    const failed =
      !verification.isReachable && status >= 400 && observesFailure;
    attempts.push({
      endpoint,
      id: verification.id,
      httpStatus: verification.httpStatus,
      hasSsl: verification.hasSsl,
      outcome: reachable
        ? ("reachable" as const)
        : failed
          ? ("failed" as const)
          : ("unavailable" as const),
    });
    if (reachable) {
      observed = true;
      score = Math.max(score, verification.hasSsl ? 50 : 40);
    } else if (failed) {
      observed = true;
    } else {
      unavailable = true;
    }
  }
  // One bounded observation per run, even if several URLs alias the same project.
  return {
    score,
    observed,
    attempts,
    unavailable:
      unavailable ||
      !!evidence.deploymentUrls?.some((url) => !latest.has(deploymentKey(url))),
  };
}
