import type { RepositoryDetectedSignals } from "@devrank/contracts";
import type { Signal } from "../collectors/github/repositorySignals";
import {
  compareText,
  isFromRun,
  type preparePlatforms,
  type ScoringEvidence,
} from "./evidence";

type Signals = RepositoryDetectedSignals;
type Repository = {
  repoFullName: string;
  treeKey: string;
  evidenceId: string | null;
  detectedSignals: Signals;
  qualityScore: number;
  commitCount: number | null;
  commitCountIsLowerBound: boolean;
  lastCommitAt: string | null;
};

export const implementationSignals = [
  "api_routes",
  "database_schema",
  "database_migrations",
  "unit_tests",
  "integration_tests",
  "architecture_layout",
] as const satisfies readonly Signal[];

export function hasSignal(repo: Repository, signal: Signal) {
  return repo.detectedSignals.signals.includes(signal);
}

export function signalUnavailable(repo: Repository, signal: Signal) {
  if (hasSignal(repo, signal)) return false;
  const { scanStatus, signalAvailability } = repo.detectedSignals;
  if (
    signalAvailability &&
    typeof signalAvailability === "object" &&
    signal in signalAvailability
  ) {
    return (
      (signalAvailability as Record<string, unknown>)[signal] !== "missing"
    );
  }
  return scanStatus !== "complete" && scanStatus !== "empty";
}

export function hasImplementation(repo: Repository) {
  return implementationSignals.some((signal) => hasSignal(repo, signal));
}

export function hasTrivialImplementation(repo: Repository) {
  return (
    repo.detectedSignals.scanStatus === "complete" &&
    repo.detectedSignals.qualityFlags?.some(
      ({ kind }) => kind === "trivial_implementation",
    ) === true
  );
}

export function qualityUnavailable(repo: Repository) {
  const { qualityScoreIsLowerBound, scanStatus } = repo.detectedSignals;
  return (
    qualityScoreIsLowerBound === true ||
    (qualityScoreIsLowerBound === undefined &&
      scanStatus !== "complete" &&
      scanStatus !== "empty")
  );
}

function repoTree(signals: Signals, key: unknown) {
  const provenance = signals.provenance;
  if (
    provenance &&
    typeof provenance === "object" &&
    "treeSha" in provenance &&
    typeof provenance.treeSha === "string" &&
    /^[a-f0-9]{40}$/i.test(provenance.treeSha)
  ) {
    return `github-tree:${provenance.treeSha.toLowerCase()}`;
  }
  return typeof key === "string" && /^github-tree:[a-f0-9]{40}$/i.test(key)
    ? key.toLowerCase()
    : null;
}

export function prepareRepositories(
  evidence: ScoringEvidence,
  platforms: ReturnType<typeof preparePlatforms>,
) {
  const { githubSnapshot, githubMetrics } = platforms;
  const metadata = new Map(
    githubMetrics?.repositories.map((repo) => [
      repo.repoFullName.toLowerCase(),
      repo,
    ]),
  );
  const exclusions = new Set(
    githubMetrics?.repositoryScan?.exclusions.map((repo) =>
      repo.repoFullName.toLowerCase(),
    ),
  );
  const scans =
    githubSnapshot &&
    evidence.github?.snapshot.id === githubSnapshot.id &&
    isFromRun(evidence.github.snapshot, evidence)
      ? evidence.github.repositoryScans
      : [];
  const stored = (evidence.repositories ?? [])
    .filter((repo) => isFromRun(repo, evidence))
    .sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        compareText(a.id, b.id),
    );

  const attempted = new Set(exclusions);
  const names = new Set<string>();
  const trees = new Set<string>();
  const githubIds = new Set<number>();
  const repositories: Repository[] = [];
  let unkeyedScan = false;
  const handle = platforms.githubHandle ?? githubMetrics?.handle.toLowerCase();

  // Live scans can preserve confirmed technical signals even when commit counts failed.
  // The collector can emit a later canonical record for a tree whose first scan lacked metadata.
  const priority = (scan: (typeof scans)[number] | (typeof stored)[number]) =>
    "isFork" in scan ? 1 : scan.evidence ? 0 : 2;
  for (const scan of [...scans, ...stored].sort(
    (a, b) =>
      priority(a) - priority(b) ||
      compareText(a.repoFullName.toLowerCase(), b.repoFullName.toLowerCase()),
  )) {
    const name = scan.repoFullName.toLowerCase();
    if (handle && name.split("/")[0] !== handle) continue;
    const record = "isFork" in scan ? scan : scan.evidence;
    if (exclusions.has(name) || record?.isFork || record?.isDuplicate) {
      attempted.add(name);
      continue;
    }
    const { detectedSignals, qualityScore } = scan;
    const key = repoTree(
      detectedSignals,
      "isFork" in scan
        ? detectedSignals.deduplicationKey
        : scan.deduplicationKey,
    );
    if (!key || qualityScore === null) {
      unkeyedScan = true;
      continue;
    }
    const metrics = metadata.get(name);
    const githubId = metrics?.githubRepositoryId;
    attempted.add(name);
    if (
      names.has(name) ||
      trees.has(key) ||
      (githubId !== undefined && githubIds.has(githubId))
    )
      continue;
    names.add(name);
    trees.add(key);
    if (githubId !== undefined) githubIds.add(githubId);
    repositories.push({
      repoFullName: scan.repoFullName,
      treeKey: key,
      evidenceId: record?.id ?? null,
      detectedSignals,
      qualityScore,
      commitCount: metrics
        ? metrics.commitCount
        : (record?.commitCount ?? null),
      commitCountIsLowerBound:
        metrics?.commitCountIsLowerBound ??
        detectedSignals.commitCountIsLowerBound === true,
      lastCommitAt: metrics?.lastCommitAt ?? null,
    });
  }

  return {
    repositories,
    hasEvidence: platforms.githubExpected || stored.length > 0,
    incomplete:
      unkeyedScan ||
      (githubMetrics
        ? !githubMetrics.repositoryListingComplete ||
          githubMetrics.eligibleRepositoryCount > metadata.size ||
          !!githubMetrics.repositoryScan?.exclusions.some(
            (repo) => repo.reason === "scan_cap",
          ) ||
          [...metadata.keys()].some((name) => !attempted.has(name))
        : platforms.githubExpected),
    fetchedAt: githubSnapshot?.fetchedAt,
  };
}

export type RepositoryEvidenceSet = ReturnType<typeof prepareRepositories>;
