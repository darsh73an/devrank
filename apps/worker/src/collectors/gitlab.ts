import { createHash, randomUUID } from "node:crypto";
import { PlatformSnapshotSchema, IsoDateTimeSchema } from "@devrank/contracts";
import { z } from "zod";
import { GithubRequestError } from "./github";
import { gitShaSchema, githubTreeSchema } from "./github/repositoryAnalyzer";
import type { RepositoryAnalysisCache } from "./github/repositoryAnalysisCache";
import { scanGithubRepository } from "./github/repositoryScanner";
import {
  githubRepositoryEvidenceSchema,
  repositoryExclusionSchema,
  type RepositoryExclusion,
} from "./github/schemas";
import {
  readJson,
  platformRetryAfter,
  platformHttpFailure,
  withRequestTimeout,
} from "./http";

const count = z.number().int().nonnegative();
const segment = z.string().regex(/^[a-z\d_][a-z\d_.-]*$/i);
const user = z.object({ id: count.positive(), username: segment });
const project = z.object({
  id: count.positive(),
  path: segment,
  path_with_namespace: z.string(),
  visibility: z.string(),
  namespace: z
    .object({ id: count.positive(), kind: z.string(), full_path: z.string() })
    .optional(),
  owner: z.object({ id: count }).optional(),
  forked_from_project: z.unknown().optional(),
  default_branch: z
    .string()
    .min(1)
    .refine((name) => name !== "." && name !== "..")
    .nullish(),
  star_count: count,
  // Public issue-only projects may omit both default_branch and forks_count.
  forks_count: count.optional(),
  description: z.string().nullable(),
  last_activity_at: IsoDateTimeSchema,
});
const commit = z.object({
  id: gitShaSchema,
  committed_date: IsoDateTimeSchema,
});
const entry = z.object({
  id: gitShaSchema,
  path: z.string(),
  mode: z.string().regex(/^(040000|100644|100755|120000|160000)$/),
  type: z.enum(["tree", "blob", "commit"]),
});
const repository = githubRepositoryEvidenceSchema.extend({
  languagePercentages: z.record(z.string(), z.number().min(0).max(100)),
  projectCommitCount: count,
  projectCommitCountIsLowerBound: z.boolean(),
  lastActivityAt: IsoDateTimeSchema,
  lastProjectCommitAt: IsoDateTimeSchema,
});
export const gitlabMetricsSchema = z.object({
  handle: segment,
  repositoryListingComplete: z.boolean(),
  eligibleRepositoryCount: count,
  repositories: repository.array(),
  repositoryScan: z.object({ exclusions: repositoryExclusionSchema.array() }),
  provenance: z.object({ source: z.literal("gitlab_rest") }),
});
const invalid = () => new GithubRequestError(200, "invalid_response");
function parse<T>(schema: z.ZodType<T>, data: unknown) {
  const result = schema.safeParse(data);
  if (!result.success) throw invalid();
  return result.data;
}

// GitLab returns tree entries without the root ID. Encode Git's ordered root
// object from the immediate children only, including the IDs of subtrees.
export function rootTree(entries: z.infer<typeof entry>[]) {
  const root = entries.filter((e) => !e.path.includes("/"));
  const sortKey = (e: (typeof root)[number]) =>
    Buffer.from(e.path + (e.type === "tree" ? "/" : ""));
  const body = Buffer.concat(
    root
      .sort((a, b) => sortKey(a).compare(sortKey(b)))
      .flatMap((e) => [
        Buffer.from(`${e.mode.replace(/^0/, "")} ${e.path}\0`),
        Buffer.from(e.id, "hex"),
      ]),
  );
  return createHash("sha1")
    .update(`tree ${body.length}\0`)
    .update(body)
    .digest("hex");
}
export async function collectGitlab(
  input: {
    candidateProfileId: string;
    collectionRunId: string;
    handle: string;
    expectedProviderId?: string | null;
  },
  fetchHttp: typeof fetch,
  cache?: RepositoryAnalysisCache,
) {
  async function get(path: string, graphql = false) {
    return withRequestTimeout(
      10000,
      async (signal) => {
        try {
          const response = await fetchHttp(
            (graphql
              ? "https://gitlab.com/api/graphql?query="
              : "https://gitlab.com/api/v4") + path,
            {
              redirect: "error",
              signal,
            },
          );
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            const retry = platformRetryAfter(response, Date.now());
            throw new GithubRequestError(
              response.status,
              platformHttpFailure(response.status, retry),
              retry ? new Date(retry) : undefined,
            );
          }
          return await readJson(response, invalid);
        } catch (error) {
          if (error instanceof TypeError)
            throw new GithubRequestError(503, "network_error");
          throw error;
        }
      },
      () => new GithubRequestError(504, "timeout"),
    );
  }
  async function list<T>(path: string, schema: z.ZodType<T>, limit: number) {
    const rows: T[] = [];
    for (let page = 1; page <= limit; page++) {
      const data = parse(
        z.array(schema).max(100),
        await get(`${path}&per_page=100&page=${page}`),
      );
      rows.push(...data);
      if (data.length < 100) return { rows, complete: true };
    }
    return { rows, complete: false };
  }
  const { handle, expectedProviderId, ...scope } = input;
  const [profile] = parse(
    user.array().max(1),
    await get("/users?username=" + encodeURIComponent(handle)),
  );
  if (!profile) throw new GithubRequestError(404);
  // A recycled username must not populate even the private analysis cache.
  if (
    profile.username.toLowerCase() !== handle.toLowerCase() ||
    (expectedProviderId != null && String(profile.id) !== expectedProviderId)
  )
    throw invalid();
  const projects = await list(
    `/users/${profile.id}/projects?visibility=public&order_by=last_activity_at&sort=desc`,
    project
      .pick({
        id: true,
        path_with_namespace: true,
        namespace: true,
        owner: true,
      })
      .extend({ visibility: z.string().optional() }),
    3,
  );
  // Anonymous listings can omit owner and fork information. Require the
  // public project detail to match the listed ID and personal namespace.
  const candidates = projects.rows.filter(
    (p) =>
      (!p.visibility || p.visibility === "public") &&
      p.path_with_namespace.startsWith(profile.username + "/"),
  );
  if (new Set(candidates.map((row) => row.id)).size !== candidates.length)
    throw invalid();
  const repositories: z.infer<typeof repository>[] = [];
  const exclusions: RepositoryExclusion[] = [];
  const repositoryScans = [];
  const accepted = new Map<string, string>();
  const owners = [];
  let complete = projects.complete && candidates.length <= 10;
  for (const listing of candidates.slice(0, 10)) {
    const base = "/projects/" + listing.id;
    const p = parse(project, await get(base));
    // The numeric user listing scopes projects to a personal namespace.
    // Anonymous details omit owner. Namespace IDs are distinct from user IDs.
    const personal =
      listing.namespace?.kind === "user" &&
      listing.namespace.full_path === profile.username &&
      p.namespace?.kind === "user" &&
      p.namespace.id === listing.namespace.id &&
      p.namespace.full_path === profile.username;
    if (
      p.id !== listing.id ||
      p.path_with_namespace !== listing.path_with_namespace ||
      p.visibility !== "public" ||
      (listing.owner && listing.owner.id !== profile.id) ||
      (p.owner && p.owner.id !== profile.id) ||
      (!personal && (!p.owner || p.namespace || listing.namespace)) ||
      p.path_with_namespace !== profile.username + "/" + p.path
    ) {
      complete = false;
      continue;
    }
    if (p.forked_from_project || !p.default_branch) continue;
    if (p.forks_count === undefined) throw invalid();
    // REST can omit forked_from_project even on a fork. Do not infer
    // originality from that omission or accept a moved/replaced project.
    const query = `{project(fullPath:${JSON.stringify(p.path_with_namespace)}){id fullPath isForked}}`;
    const forkStatus = parse(
      z.object({
        errors: z.never().optional(),
        data: z.object({
          project: z.object({
            id: z.literal(`gid://gitlab/Project/${p.id}`),
            fullPath: z.literal(p.path_with_namespace),
            isForked: z.boolean(),
          }),
        }),
      }),
      await get(encodeURIComponent(query), true),
    );
    if (forkStatus.data.project.isForked) continue;
    owners.push({
      name: p.path,
      owner: { login: profile.username, id: profile.id },
    });
    const defaultBranch = p.default_branch;
    const head = parse(
      commit,
      await get(
        base + "/repository/commits/" + encodeURIComponent(defaultBranch),
      ),
    );
    const ref = "?ref=" + head.id;
    const history = await list(
      base + "/repository/commits?ref_name=" + head.id,
      commit,
      3,
    );
    if (
      history.rows[0]?.id !== head.id ||
      new Set(history.rows.map((row) => row.id)).size !== history.rows.length
    )
      throw invalid();
    const languages = parse(
      repository.shape.languagePercentages,
      await get(base + "/languages"),
    );
    const files = await list(
      base + "/repository/tree" + ref + "&recursive=true",
      entry,
      20,
    );
    if (!files.complete) {
      complete = false;
      continue;
    }
    const sha = rootTree(files.rows);
    const inventory = parse(githubTreeSchema, {
      sha,
      truncated: false,
      tree: files.rows.map((e) => ({ ...e, sha: e.id })),
    });
    const meta = parse(repository, {
      githubRepositoryId: p.id,
      repoFullName: p.path_with_namespace,
      repoUrl: "https://gitlab.com/" + p.path_with_namespace,
      defaultBranch,
      description: p.description,
      stars: p.star_count,
      forks: p.forks_count,
      lastPushedAt: null,
      primaryLanguage:
        Object.entries(languages).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      languages: null,
      languagePercentages: languages,
      commitCount: null,
      commitCountIsLowerBound: false,
      lastCommitAt: null,
      latestCommitSha: head.id,
      projectCommitCount: history.rows.length,
      projectCommitCountIsLowerBound: !history.complete,
      lastActivityAt: p.last_activity_at,
      lastProjectCommitAt: head.committed_date,
    });
    repositories.push(meta);
    const result = await scanGithubRepository(
      {
        head: { sha: head.id, commit: { tree: { sha } } },
        inventory,
        async blob(id) {
          const data = parse(
            z.object({
              sha: gitShaSchema,
              size: count,
              content: z.string(),
              encoding: z.literal("base64"),
            }),
            await get(base + "/repository/blobs/" + id),
          );
          return data;
        },
      },
      { fork: false, size: files.rows.length },
      meta,
      { ...scope, now: () => new Date() },
      accepted,
      cache,
    );
    if (result.exclusion) {
      exclusions.push(result.exclusion);
      continue;
    }
    const scan = result.scan;
    if (scan.deduplicationKey && scan.qualityScore !== null)
      accepted.set(scan.deduplicationKey, scan.repoFullName);
    repositoryScans.push(scan);
  }
  const fetchedAt = new Date().toISOString();
  const normalizedMetrics = gitlabMetricsSchema.parse({
    handle: profile.username,
    repositoryListingComplete: complete,
    eligibleRepositoryCount: owners.length,
    repositories,
    repositoryScan: { exclusions },
    provenance: { source: "gitlab_rest" },
  });
  const snapshot = PlatformSnapshotSchema.parse({
    ...scope,
    id: randomUUID(),
    platform: "gitlab",
    collectionMethod: "auto_fetched",
    rawPayload: {
      profile,
      repositories: owners,
    },
    normalizedMetrics,
    trustWeight: 1,
    fetchedAt,
    createdAt: fetchedAt,
  });
  return { snapshot, repositories, repositoryScans };
}
