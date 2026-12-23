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
  const primary = providerRepositories(evidence, platforms, "github");
  if (!platforms.gitlabExpected) return { ...primary, activity: primary };
  const secondary = providerRepositories(evidence, platforms, "gitlab");
  const trees = new Set(primary.repositories.map((repo) => repo.treeKey));
  return {
    activity:
      platforms.githubExpected || primary.repositories.length
        ? primary
        : { ...primary, incomplete: true },
    repositories: [
      ...primary.repositories,
      ...secondary.repositories.filter((repo) => !trees.has(repo.treeKey)),
    ],
    hasEvidence: primary.hasEvidence || secondary.hasEvidence,
    incomplete: primary.incomplete || secondary.incomplete,
    fetchedAt: primary.fetchedAt ?? secondary.fetchedAt,
  };
}
function providerRepositories(
  evidence: ScoringEvidence,
  platforms: ReturnType<typeof preparePlatforms>,
  provider: "github" | "gitlab",
) {
  const lab = provider === "gitlab";
  const snapshot = lab ? platforms.gitlabSnapshot : platforms.githubSnapshot;
  const metricsForHost = lab
    ? platforms.gitlabMetrics
    : platforms.githubMetrics;
  const expected = lab ? platforms.gitlabExpected : platforms.githubExpected;
  const metadata = new Map(
    metricsForHost?.repositories.map((repo) => [
      repo.repoFullName.toLowerCase(),
      repo,
    ]),
  );
  const exclusions = new Set(
    metricsForHost?.repositoryScan?.exclusions.map((repo) =>
      repo.repoFullName.toLowerCase(),
    ),
  );
  const scans =
    !lab &&
    snapshot &&
    evidence.github?.snapshot.id === snapshot.id &&
    isFromRun(evidence.github.snapshot, evidence)
      ? evidence.github.repositoryScans
      : [];
  const stored = (evidence.repositories ?? [])
    .filter(
      (repo) =>
        isFromRun(repo, evidence) &&
        repo.repoUrl.startsWith("https://gitlab.com/") === lab,
    )
    .sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        compareText(a.id, b.id),
    );

  const attempted = new Set(exclusions);
  const names = new Set<string>();
  const trees = new Set<string>();
  const repositoryIds = new Set<number>();
  const repositories: Repository[] = [];
  let unkeyedScan = false;
  const handle =
    (lab ? undefined : platforms.githubHandle) ??
    metricsForHost?.handle.toLowerCase();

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
    if (lab) {
      const project = metadata.get(name);
      const pinned = scan.detectedSignals.provenance;
      if (
        !project ||
        (project.latestCommitSha &&
          (!pinned ||
            typeof pinned !== "object" ||
            !("commitSha" in pinned) ||
            pinned.commitSha !== project.latestCommitSha))
      )
        continue;
    }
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
    const repositoryId = metrics?.githubRepositoryId;
    attempted.add(name);
    if (
      names.has(name) ||
      trees.has(key) ||
      (repositoryId !== undefined && repositoryIds.has(repositoryId))
    )
      continue;
    names.add(name);
    trees.add(key);
    if (repositoryId !== undefined) repositoryIds.add(repositoryId);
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
    hasEvidence: expected || stored.length > 0,
    incomplete:
      unkeyedScan ||
      (metricsForHost
        ? !metricsForHost.repositoryListingComplete ||
          metricsForHost.eligibleRepositoryCount > metadata.size ||
          !!metricsForHost.repositoryScan?.exclusions.some(
            (repo) => repo.reason === "scan_cap",
          ) ||
          [...metadata.keys()].some((name) => !attempted.has(name))
        : expected),
    fetchedAt: snapshot?.fetchedAt,
  };
}

export type RepositoryEvidenceSet = ReturnType<typeof prepareRepositories>;
