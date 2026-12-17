import { randomUUID } from "node:crypto";
import {
  IdSchema,
  IsoDateTimeSchema,
  PlatformSnapshotSchema,
  PLATFORM_METADATA,
} from "@devrank/contracts";
import { z } from "zod";
import type { SampleLimits } from "../../code-analysis/sample";
import {
  createGithubClient,
  GithubRequestError,
  pageFor,
  type GithubClient,
  type GithubClientOptions,
} from "./client";
import type { RepositoryAnalysisCache } from "./repositoryAnalysisCache";
import {
  inspectCommitDiversity,
  type sourceSignatureSchema,
} from "./repositoryQualitySignals";
import { scanGithubRepository } from "./repositoryScanner";
import {
  githubCommitsSchema,
  githubHandleSchema,
  githubLanguagesSchema,
  githubMetricsSchema,
  githubProfileSchema,
  githubRepositoryEvidenceSchema,
  githubRepositoryPageSchema,
  githubRepositorySchema,
  repositoryIdentity,
  type GithubCollectionIssue,
  type GithubRepository,
  type RepositoryExclusion,
} from "./schemas";

const scanLimitSchema = z.number().int().nonnegative();
const inputSchema = z.object({
  handle: githubHandleSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  userToken: z.string().optional(),
  repositoryScanLimit: scanLimitSchema.optional(),
});
const platformObservationSchema = z.object({
  profile: githubProfileSchema,
  repos: githubRepositorySchema.array(),
  metrics: githubMetricsSchema.omit({ repositoryScan: true }),
  exclusions:
    githubMetricsSchema.shape.repositoryScan.unwrap().shape.exclusions,
  fetchedAt: IsoDateTimeSchema,
});
type PlatformObservation = z.infer<typeof platformObservationSchema>;

export function readGithubPlatformObservation(
  value: unknown,
  handle: string,
): PlatformObservation | undefined {
  const parsed = platformObservationSchema.safeParse(value).data;
  if (
    !parsed ||
    !parsed.metrics.repositoryListingComplete ||
    parsed.metrics.issues.length ||
    parsed.profile.login.toLowerCase() !== handle.toLowerCase() ||
    parsed.metrics.handle !== parsed.profile.login ||
    parsed.exclusions.some(
      ({ repoFullName, reason }) =>
        !/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repoFullName) ||
        repoFullName.split("/")[0].toLowerCase() !== handle.toLowerCase() ||
        (reason !== "fork" && reason !== "scan_cap"),
    ) ||
    parsed.repos.length !== parsed.metrics.repositories.length ||
    parsed.repos.some(
      (repo, index) =>
        repo.private ||
        repo.fork ||
        repo.owner.login.toLowerCase() !== handle.toLowerCase() ||
        (repo.visibility && repo.visibility !== "public") ||
        repo.id !== parsed.metrics.repositories[index].githubRepositoryId ||
        repo.default_branch !==
          parsed.metrics.repositories[index].defaultBranch ||
        repositoryIdentity(repo).repoFullName !==
          parsed.metrics.repositories[index].repoFullName,
    )
  )
    return;
  return {
    ...parsed,
    profile: { ...parsed.profile, name: null },
    repos: parsed.repos.map((repo) => ({ ...repo, description: null })),
    exclusions: parsed.exclusions.map(
      ({ repoFullName, githubRepositoryId, reason }) => ({
        repoFullName,
        githubRepositoryId,
        reason,
        provenance: { repoUrl: `https://github.com/${repoFullName}` },
      }),
    ),
    metrics: {
      ...parsed.metrics,
      profileUrl: PLATFORM_METADATA.github.buildProfileUrl(
        parsed.profile.login,
      ),
      provenance: {
        source: "github_rest",
        profileEndpoint: `https://api.github.com/users/${handle}`,
        repositoriesEndpoint: `https://api.github.com/users/${parsed.profile.login}/repos?type=owner&sort=pushed&direction=desc&per_page=100`,
        commitScope:
          "candidate-authored commits reachable from each default branch",
      },
      repositories: parsed.metrics.repositories.map((repo) => ({
        ...repo,
        repoUrl: `https://github.com/${repo.repoFullName}`,
        description: null,
      })),
    },
  };
}

type GithubCollectorOptions = Omit<GithubClientOptions, "userToken"> & {
  revalidateProfileIdentity?: boolean;
  createId?: () => string;
  repositoryScanLimit?: number;
  onScanStart?: () => Promise<void>;
  platformCache?: (
    load: () => Promise<PlatformObservation>,
    validateHit: (cached: PlatformObservation) => Promise<boolean>,
  ) => Promise<PlatformObservation>;
  repositoryCache?: RepositoryAnalysisCache;
  codeSampleLimits?: SampleLimits;
};

function recordIssue(
  issues: GithubCollectionIssue[],
  context: Pick<GithubCollectionIssue, "stage" | "page" | "repoFullName">,
  error: unknown,
) {
  const failure =
    error instanceof z.ZodError
      ? new GithubRequestError(200, "invalid_response")
      : error;
  if (!(failure instanceof GithubRequestError)) throw failure;
  issues.push({
    ...context,
    reason: failure.reason,
    status: failure.status,
    ...(failure.retryAt ? { retryAt: failure.retryAt.toISOString() } : {}),
  });
}

async function listRepositories(
  client: GithubClient,
  handle: string,
  endpoint: `/${string}`,
  issues: GithubCollectionIssue[],
) {
  const repositories = new Map<number, GithubRepository>();
  let page = 1;
  while (true) {
    try {
      const result = await client.request(`${endpoint}&page=${page}`);
      const rows = githubRepositoryPageSchema.parse(result.data);
      let malformedRow = false;
      for (const row of rows) {
        const repo = githubRepositorySchema.safeParse(row).data;
        if (!repo) {
          malformedRow = true;
          continue;
        }
        if (
          !repo.private &&
          (repo.visibility === undefined || repo.visibility === "public") &&
          repo.owner.login.toLowerCase() === handle.toLowerCase()
        ) {
          repositories.set(repo.id, repo);
        }
      }
      if (malformedRow)
        recordIssue(
          issues,
          { stage: "repositories", page },
          new GithubRequestError(200, "invalid_response"),
        );
      const next = pageFor(result.headers, "next");
      if (next === undefined) break;
      if (next !== page + 1)
        throw new GithubRequestError(200, "invalid_response");
      page = next;
    } catch (error) {
      recordIssue(issues, { stage: "repositories", page }, error);
      break;
    }
  }
  return [...repositories.values()].sort((left, right) => {
    const pushedAt = (repo: GithubRepository) =>
      repo.pushed_at ? Date.parse(repo.pushed_at) : -Infinity;
    return pushedAt(right) - pushedAt(left) || left.id - right.id;
  });
}

async function collectRepository(
  client: GithubClient,
  repo: GithubRepository,
  handle: string,
  issues: GithubCollectionIssue[],
) {
  const identity = repositoryIdentity(repo);
  const { repoFullName } = identity;
  const path = `/repos/${repoFullName}` as const;
  let languages: z.infer<typeof githubLanguagesSchema> | null = null;
  try {
    languages = githubLanguagesSchema.parse(
      (await client.request(`${path}/languages`)).data,
    );
  } catch (error) {
    recordIssue(issues, { stage: "languages", repoFullName }, error);
  }

  let commitCount: number | null = null;
  let commitCountIsLowerBound = false;
  let latestCommit: z.infer<typeof githubCommitsSchema>[number] | undefined;
  const commitQuery = new URLSearchParams({
    sha: repo.default_branch,
    author: handle,
    per_page: "1",
  });
  try {
    const result = await client.request(`${path}/commits?${commitQuery}`);
    const [commit] = githubCommitsSchema.parse(result.data);
    const last = pageFor(result.headers, "last");
    const next = pageFor(result.headers, "next");
    if (
      (!commit && (last || next)) ||
      (next !== undefined && next !== 2) ||
      (last !== undefined && last < (next ?? 1))
    )
      throw new GithubRequestError(200, "invalid_response");

    // With one result per page, the last page number is the total count.
    commitCount = commit ? (last ?? 1) : 0;
    commitCountIsLowerBound = last === undefined && next !== undefined;
    latestCommit = commit;
  } catch (error) {
    if (
      error instanceof GithubRequestError &&
      error.status === 409 &&
      repo.size === 0
    ) {
      commitCount = 0;
    } else {
      recordIssue(issues, { stage: "commits", repoFullName }, error);
    }
  }

  return githubRepositoryEvidenceSchema.parse({
    ...identity,
    description: repo.description,
    primaryLanguage: repo.language,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    lastPushedAt: repo.pushed_at,
    defaultBranch: repo.default_branch,
    languages,
    commitCount,
    commitCountIsLowerBound,
    lastCommitAt: latestCommit?.commit.author?.date ?? null,
    latestCommitSha: latestCommit?.sha ?? null,
  });
}

export function createGithubCollector(options: GithubCollectorOptions = {}) {
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? randomUUID;
  const defaultScanLimit = scanLimitSchema.parse(
    options.repositoryScanLimit ?? 10,
  );

  return async function collectGithub(rawInput: z.input<typeof inputSchema>) {
    const {
      handle,
      userToken,
      candidateProfileId,
      collectionRunId,
      repositoryScanLimit = defaultScanLimit,
    } = inputSchema.parse(rawInput);
    const client = createGithubClient({ ...options, userToken });
    let revalidatedListing:
      { handle: string; repositories: GithubRepository[] } | undefined;
    const profilePath = `/users/${handle}` as const;
    async function readProfile() {
      const response = await client.request(profilePath);
      const profile = githubProfileSchema.safeParse(response.data).data;
      if (profile?.login.toLowerCase() !== handle.toLowerCase())
        throw new GithubRequestError(200, "invalid_response");
      return profile;
    }
    let revalidatedProfile: Awaited<ReturnType<typeof readProfile>> | undefined;
    async function collectPlatform(): Promise<PlatformObservation> {
      const profile = revalidatedProfile ?? (await readProfile());

      const issues: GithubCollectionIssue[] = [];
      const repositoryPath =
        `/users/${profile.login}/repos?type=owner&sort=pushed&direction=desc&per_page=100` as const;
      const listed =
        revalidatedListing?.handle.toLowerCase() === profile.login.toLowerCase()
          ? revalidatedListing.repositories
          : await listRepositories(
              client,
              profile.login,
              repositoryPath,
              issues,
            );
      const repositoryListingComplete = issues.length === 0;
      const candidates = listed.filter((repo) => !repo.fork);
      const repos = candidates.slice(0, repositoryScanLimit);
      const exclusions: RepositoryExclusion[] = [];
      for (const [reason, excluded] of [
        ["fork", listed.filter((repo) => repo.fork)],
        ["scan_cap", candidates.slice(repositoryScanLimit)],
      ] as const) {
        for (const repo of excluded) {
          const { repoUrl, ...identity } = repositoryIdentity(repo);
          exclusions.push({ ...identity, reason, provenance: { repoUrl } });
        }
      }
      const repositories = [];
      const languages = new Map<string, number>();
      const activityComplete =
        repositoryListingComplete && repos.length === candidates.length;
      let languagesComplete = activityComplete;
      let hasLanguageData = false;
      let commitCount: number | null = null;
      let commitsComplete = activityComplete;

      // Keep enrichment requests sequential to reduce secondary rate limiting.
      for (const repo of repos) {
        const evidence = await collectRepository(
          client,
          repo,
          profile.login,
          issues,
        );
        repositories.push(evidence);
        if (evidence.languages === null) {
          languagesComplete = false;
        } else {
          hasLanguageData = true;
          for (const [name, bytes] of Object.entries(evidence.languages))
            languages.set(name, (languages.get(name) ?? 0) + bytes);
        }
        if (evidence.commitCount !== null)
          commitCount = (commitCount ?? 0) + evidence.commitCount;
        if (evidence.commitCount === null || evidence.commitCountIsLowerBound)
          commitsComplete = false;
      }

      const metrics = platformObservationSchema.shape.metrics.parse({
        handle: profile.login,
        profileUrl: PLATFORM_METADATA.github.buildProfileUrl(profile.login),
        profileCreatedAt: profile.created_at,
        followers: profile.followers,
        following: profile.following,
        publicRepositoryCount: profile.public_repos,
        eligibleRepositoryCount: candidates.length,
        repositoryListingComplete,
        languages:
          languagesComplete || hasLanguageData
            ? Object.fromEntries(languages)
            : null,
        languagesComplete,
        commitCount: commitsComplete ? (commitCount ?? 0) : commitCount,
        commitCountIsLowerBound: commitCount !== null && !commitsComplete,
        repositories,
        issues,
        provenance: {
          source: "github_rest",
          profileEndpoint: `https://api.github.com${profilePath}`,
          repositoriesEndpoint: `https://api.github.com${repositoryPath}`,
          commitScope:
            "candidate-authored commits reachable from each default branch",
        },
      });
      return {
        profile,
        repos,
        metrics,
        exclusions,
        fetchedAt: now().toISOString(),
      };
    }
    const { profile, repos, metrics, exclusions, fetchedAt } =
      options.platformCache
        ? await options.platformCache(collectPlatform, async (cached) => {
            if (options.revalidateProfileIdentity) {
              revalidatedProfile = await readProfile();
              if (
                !revalidatedProfile.id ||
                revalidatedProfile.id !== cached.profile.id
              )
                return false;
            }
            // A repo can become private, move, or change its default branch within the platform TTL.
            const issues: GithubCollectionIssue[] = [];
            const path =
              `/users/${cached.profile.login}/repos?type=owner&sort=pushed&direction=desc&per_page=100` as const;
            const listed = await listRepositories(
              client,
              cached.profile.login,
              path,
              issues,
            );
            const [issue] = issues;
            if (issue)
              throw new GithubRequestError(
                issue.status,
                issue.reason,
                issue.retryAt ? new Date(issue.retryAt) : undefined,
              );
            revalidatedListing = {
              handle: cached.profile.login,
              repositories: listed,
            };
            const current = listed.filter((repo) => !repo.fork);
            const identity = (repo: GithubRepository) =>
              JSON.stringify([
                repo.id,
                repo.owner.login,
                repo.owner.id,
                repo.name,
                repo.default_branch,
                repo.is_template ?? false,
              ]);
            return (
              current.length === cached.metrics.eligibleRepositoryCount &&
              Math.min(current.length, repositoryScanLimit) ===
                cached.repos.length &&
              current
                .slice(0, repositoryScanLimit)
                .every(
                  (repo, index) =>
                    cached.repos[index] &&
                    identity(repo) === identity(cached.repos[index]),
                )
            );
          })
        : await collectPlatform();
    await options.onScanStart?.();
    const repositoryScans = [];
    const sourceGroups = new Map<string, Map<string, string>>();
    const signatureByRepository = new Map<
      string,
      z.infer<typeof sourceSignatureSchema>
    >();
    const historyPins = new Map<
      string,
      { metadata: (typeof metrics.repositories)[number]; commitSha: string }
    >();
    const acceptedTrees = new Map<string, string>();
    for (const [index, repo] of repos.entries()) {
      const metadata = metrics.repositories[index];
      const { scan, exclusion, sourceSignature, commitSha } =
        await scanGithubRepository(
          client,
          repo,
          metadata,
          {
            candidateProfileId,
            collectionRunId,
            now,
          },
          acceptedTrees,
          options.repositoryCache,
          options.codeSampleLimits,
        );
      if (exclusion) {
        exclusions.push(exclusion);
        continue;
      }
      repositoryScans.push(scan);
      if (
        commitSha &&
        scan.detectedSignals.scanStatus === "complete" &&
        !scan.detectedSignals.qualityFlags?.some(
          ({ kind }) => kind === "trivial_implementation",
        )
      )
        historyPins.set(scan.repoFullName, { metadata, commitSha });
      if (sourceSignature && scan.deduplicationKey) {
        const { digest } = sourceSignature;
        const group = sourceGroups.get(digest) ?? new Map<string, string>();
        if (!group.has(scan.deduplicationKey) || scan.evidence)
          group.set(scan.deduplicationKey, scan.repoFullName);
        sourceGroups.set(digest, group);
        signatureByRepository.set(scan.repoFullName, sourceSignature);
      }
      if (scan.evidence && scan.deduplicationKey)
        acceptedTrees.set(scan.deduplicationKey, scan.repoFullName);
    }

    // Optional history checks run only after all primary GitHub evidence is collected.
    for (const scan of repositoryScans) {
      const flags = [...(scan.detectedSignals.qualityFlags ?? [])];
      const pin = historyPins.get(scan.repoFullName);
      if (pin) {
        const history = await inspectCommitDiversity(
          client,
          pin.metadata,
          pin.commitSha,
        );
        if (history) flags.push(history);
      }
      const signature = signatureByRepository.get(scan.repoFullName);
      const group = signature && sourceGroups.get(signature.digest);
      if (signature && group && group.size >= 2) {
        const names = [...group.entries()]
          .filter(([tree]) => tree !== scan.deduplicationKey)
          .map(([, name]) => name)
          .sort();
        flags.push({
          kind: "shared_source",
          sourceBlobs: signature.sourceBlobs,
          files: signature.files,
          relatedRepositories: names.slice(0, 5),
          matchingRepositories: group.size,
        });
      }
      if (!flags.length) continue;
      scan.detectedSignals.qualityFlags = flags;
      if (scan.evidence) scan.evidence.detectedSignals = scan.detectedSignals;
    }

    const normalizedMetrics = githubMetricsSchema.parse({
      ...metrics,
      repositoryScan: {
        limit: repositoryScanLimit,
        attemptedCount: repos.length,
        evidenceCount: acceptedTrees.size,
        exclusions,
      },
    });
    const snapshot = PlatformSnapshotSchema.parse({
      id: createId(),
      candidateProfileId,
      collectionRunId,
      platform: "github",
      collectionMethod: "auto_fetched",
      rawPayload: { profile, repositories: repos },
      normalizedMetrics,
      trustWeight: 1,
      fetchedAt,
      createdAt: fetchedAt,
    });
    return {
      snapshot,
      repositories: normalizedMetrics.repositories,
      repositoryScans,
      repositoryScan: normalizedMetrics.repositoryScan,
    };
  };
}

export { GithubRequestError } from "./client";
