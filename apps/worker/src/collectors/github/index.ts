import { randomUUID } from "node:crypto";
import {
  IdSchema,
  IsoDateTimeSchema,
  PlatformSnapshotSchema,
  RepositoryEvidenceSchema,
  type RepositoryEvidence,
} from "@devrank/contracts";
import { z } from "zod";
import {
  createGithubClient,
  GithubRequestError,
  pageFor,
  type GithubClientOptions,
} from "./client";
import { analyzeRepository, githubTreeSchema } from "./repositoryAnalyzer";

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const handleSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i);
const githubProfileSchema = z.object({
  login: handleSchema,
  name: z.string().nullable(),
  bio: z.string().nullable(),
  public_repos: count,
  followers: count,
  following: count,
  created_at: IsoDateTimeSchema,
});
const githubRepositorySchema = z.object({
  id: count,
  name: z
    .string()
    .regex(/^[a-z0-9_.-]+$/i)
    .refine((name) => name !== "." && name !== ".."),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
  visibility: z.string().optional(),
  fork: z.boolean(),
  size: count,
  description: z.string().nullable(),
  language: z.string().nullable(),
  stargazers_count: count,
  forks_count: count,
  pushed_at: IsoDateTimeSchema.nullable(),
  default_branch: z
    .string()
    .min(1)
    .refine((branch) => branch !== "." && branch !== ".."),
});
const reposSchema = githubRepositorySchema.array();
const languagesSchema = z.record(z.string(), count);
const blobSchema = z.object({
  encoding: z.literal("base64"),
  content: z.string(),
});
const commitsSchema = z
  .array(
    z.object({
      sha: z.string().regex(/^[a-f0-9]{40}$/i),
      commit: z.object({
        author: z.object({ date: IsoDateTimeSchema }).nullable(),
      }),
    }),
  )
  .max(1);

const contributionLimit = 100;
const contributionsQuery = `
  query DevRankContributions($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      contributionsCollection(from: $from, to: $to) {
        commitContributionsByRepository(maxRepositories: ${contributionLimit}) {
          repository { nameWithOwner visibility isFork }
          contributions { totalCount }
        }
      }
    }
  }
`;
const contributionsSchema = z.object({
  data: z.object({
    user: z
      .object({
        login: handleSchema,
        contributionsCollection: z.object({
          commitContributionsByRepository: z
            .array(
              z.object({
                repository: z.object({
                  nameWithOwner: z.string(),
                  visibility: z.string(),
                  isFork: z.boolean(),
                }),
                contributions: z.object({ totalCount: count }),
              }),
            )
            .max(contributionLimit),
        }),
      })
      .nullable(),
  }),
});

const inputSchema = z.object({
  handle: handleSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  userToken: z.string().optional(),
});
type GithubCollectorOptions = Omit<GithubClientOptions, "userToken"> & {
  maxRepositories?: number;
  createId?: () => string;
};

export function createGithubCollector(options: GithubCollectorOptions = {}) {
  const repositoryLimit = z
    .number()
    .int()
    .min(1)
    .max(25)
    .parse(options.maxRepositories ?? 10);
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? randomUUID;

  return async function collectGithub(rawInput: z.input<typeof inputSchema>) {
    const input = inputSchema.parse(rawInput);
    const client = createGithubClient({
      ...options,
      userToken: input.userToken,
    });
    const profile = githubProfileSchema.parse(
      (await client.request(`/users/${input.handle}`)).data,
    );
    if (profile.login.toLowerCase() !== input.handle.toLowerCase())
      throw new Error("GitHub returned a different user profile");

    const maxRepositories = client.authenticated
      ? repositoryLimit
      : Math.min(repositoryLimit, 3);
    const repos: z.infer<typeof githubRepositorySchema>[] = [];
    const repoIds = new Set<number>();
    let repositoryListingCapped = false;
    for (let page = 1; page <= 3; page++) {
      const result = await client.request(
        `/users/${profile.login}/repos?type=owner&sort=pushed&direction=desc&per_page=100&page=${page}`,
      );
      const publicRepos = reposSchema
        .parse(result.data)
        .filter(
          (repo) =>
            !repo.private &&
            (repo.visibility === undefined || repo.visibility === "public") &&
            !repo.fork &&
            repo.size > 0 &&
            repo.owner.login.toLowerCase() === profile.login.toLowerCase(),
        );
      for (const repo of publicRepos) {
        if (repoIds.has(repo.id)) continue;
        repoIds.add(repo.id);
        repos.push(repo);
      }
      const hasNext = pageFor(result.headers, "next") !== undefined;
      repositoryListingCapped =
        repos.length > maxRepositories ||
        (hasNext && (page === 3 || repos.length >= maxRepositories));
      if (!hasNext || repos.length >= maxRepositories) break;
    }

    const collection = {
      candidateProfileId: input.candidateProfileId,
      collectionRunId: input.collectionRunId,
    };
    const evidence: RepositoryEvidence[] = [];
    const repositoryMetrics: {
      repoFullName: string;
      languages: Record<string, number>;
      commitCount: number;
      commitCountIsLowerBound: boolean;
      lastCommitAt: string | null;
    }[] = [];
    const treeIds = new Set<string>();
    const attemptedRepos = repos.slice(0, maxRepositories);
    for (const repo of attemptedRepos) {
      const repoFullName = `${profile.login}/${repo.name}`;
      const path =
        `/repos/${profile.login}/${encodeURIComponent(repo.name)}` as const;
      try {
        const tree = githubTreeSchema.parse(
          (
            await client.request(
              `${path}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`,
            )
          ).data,
        );
        const analysis = await analyzeRepository(
          repo.name,
          tree,
          async (sha) => {
            try {
              const { data } = await client.request(`${path}/git/blobs/${sha}`);
              const blob = blobSchema.parse(data);
              return Buffer.from(blob.content, "base64").toString("utf8");
            } catch (error) {
              if (error instanceof GithubRequestError && error.status === 404)
                return null;
              throw error;
            }
          },
        );
        if (!analysis) continue;

        const languages = languagesSchema.parse(
          (await client.request(`${path}/languages`)).data,
        );
        const commitQuery = new URLSearchParams({
          sha: repo.default_branch,
          author: profile.login,
          per_page: "1",
        });
        const commits = await client.request(`${path}/commits?${commitQuery}`);
        const [latestCommit] = commitsSchema.parse(commits.data);
        const last = pageFor(commits.headers, "last");
        const next = pageFor(commits.headers, "next");
        const commitCount = latestCommit ? (last ?? next ?? 1) : 0;
        const isDuplicate = treeIds.has(tree.sha);
        const row = RepositoryEvidenceSchema.parse({
          ...collection,
          id: createId(),
          repoFullName,
          repoUrl: `https://github.com/${repoFullName}`,
          description: repo.description,
          primaryLanguage: repo.language,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          isFork: repo.fork,
          commitCount,
          lastPushedAt: repo.pushed_at,
          ...analysis,
          isDuplicate,
          createdAt: now().toISOString(),
        });
        evidence.push(row);
        treeIds.add(tree.sha);
        if (!isDuplicate) {
          repositoryMetrics.push({
            repoFullName,
            languages,
            commitCount,
            commitCountIsLowerBound: last === undefined && next !== undefined,
            lastCommitAt: latestCommit?.commit.author?.date ?? null,
          });
        }
      } catch (error) {
        // Repositories can be removed or emptied between listing and inspection.
        if (!(
          error instanceof GithubRequestError &&
          (error.status === 404 || error.status === 409)
        ))
          throw error;
      }
    }

    const end = now();
    const from = new Date(end.getTime() - 90 * 86_400_000).toISOString();
    const to = end.toISOString();
    let contributions: { repoFullName: string; commitCount: number }[] | null =
      null;
    let contributionsCapped = false;
    if (client.authenticated && repositoryMetrics.length) {
      try {
        const { data } = await client.request("/graphql", {
          query: contributionsQuery,
          variables: { login: profile.login, from, to },
        });
        const user = contributionsSchema.parse(data).data.user;
        if (!user || user.login.toLowerCase() !== profile.login.toLowerCase()) {
          throw new Error("GitHub returned a different contribution profile");
        }
        const allowed = new Map(
          repositoryMetrics.map(({ repoFullName }) => [
            repoFullName.toLowerCase(),
            repoFullName,
          ]),
        );
        const matched = new Map<string, number>();
        const rows =
          user.contributionsCollection.commitContributionsByRepository;
        contributionsCapped = rows.length >= contributionLimit;
        for (const { repository, contributions } of rows) {
          const name = allowed.get(repository.nameWithOwner.toLowerCase());
          if (name && repository.visibility === "PUBLIC" && !repository.isFork)
            matched.set(name, contributions.totalCount);
        }
        contributions = [...matched].map(([repoFullName, commitCount]) => ({
          repoFullName,
          commitCount,
        }));
      } catch (error) {
        // When GraphQL access is unavailable, REST commit counts and dates still describe activity.
        if (!(
          error instanceof GithubRequestError &&
          [401, 403].includes(error.status) &&
          !error.retryAt
        ))
          throw error;
      }
    }

    const languages = new Map<string, number>();
    for (const repo of repositoryMetrics) {
      for (const [language, bytes] of Object.entries(repo.languages)) {
        languages.set(language, (languages.get(language) ?? 0) + bytes);
      }
    }
    const snapshot = PlatformSnapshotSchema.parse({
      ...collection,
      id: createId(),
      platform: "github",
      collectionMethod: "auto_fetched",
      rawPayload: {
        profile,
        repositories: attemptedRepos.map((repo) => ({
          id: repo.id,
          name: repo.name,
          size: repo.size,
          defaultBranch: repo.default_branch,
        })),
      },
      normalizedMetrics: {
        handle: profile.login,
        profileCreatedAt: profile.created_at,
        followers: profile.followers,
        following: profile.following,
        publicRepositoryCount: profile.public_repos,
        attemptedRepositoryCount: attemptedRepos.length,
        analyzedRepositoryCount: evidence.length,
        uniqueRepositoryCount: repositoryMetrics.length,
        repositoryListingCapped,
        languages: Object.fromEntries(languages),
        repositories: repositoryMetrics,
        commitCount: repositoryMetrics.reduce(
          (total, repo) => total + repo.commitCount,
          0,
        ),
        contributions:
          contributions === null
            ? null
            : {
                from,
                to,
                repositories: contributions,
                capped: contributionsCapped,
              },
      },
      trustWeight: 1,
      fetchedAt: to,
      createdAt: to,
    });
    return { snapshot, repositories: evidence };
  };
}

export { GithubRequestError } from "./client";
