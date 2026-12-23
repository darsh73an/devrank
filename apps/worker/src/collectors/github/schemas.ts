import {
  HttpUrlSchema,
  IsoDateTimeSchema,
  PlatformFailureReasonSchema,
} from "@devrank/contracts";
import { z } from "zod";

const count = z.number().int().nonnegative();
const sha = z.string().regex(/^[a-f0-9]{40}$/i);
export const githubHandleSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i);

export const githubProfileSchema = z.object({
  login: githubHandleSchema,
  id: count.positive().optional(),
  name: z.string().nullable(),
  public_repos: count,
  followers: count,
  following: count,
  created_at: IsoDateTimeSchema,
});

export const githubRepositorySchema = z.object({
  id: count.positive(),
  name: z
    .string()
    .regex(/^[a-z0-9_.-]+$/i)
    .refine((name) => name !== "." && name !== ".."),
  owner: z.object({
    login: githubHandleSchema,
    id: count.positive().optional(),
  }),
  private: z.boolean(),
  visibility: z.enum(["public", "private", "internal"]).optional(),
  fork: z.boolean(),
  is_template: z.boolean().optional(),
  size: count,
  description: z.string().nullable(),
  language: z.string().nullable(),
  stargazers_count: count,
  forks_count: count,
  pushed_at: IsoDateTimeSchema.nullable(),
  default_branch: z.string().min(1),
});
export type GithubRepository = z.infer<typeof githubRepositorySchema>;

export const githubRepositoryPageSchema = z.array(z.unknown()).max(100);
export const githubLanguagesSchema = z.record(z.string().min(1), count);
export const githubCommitsSchema = z
  .array(
    z.object({
      sha,
      commit: z.object({
        author: z.object({ date: IsoDateTimeSchema }).nullable(),
      }),
    }),
  )
  .max(1);

export const githubRepositoryEvidenceSchema = z.object({
  githubRepositoryId: count.positive(),
  repoFullName: z.string().min(1),
  repoUrl: HttpUrlSchema,
  description: z.string().nullable(),
  primaryLanguage: z.string().nullable(),
  stars: count,
  forks: count,
  lastPushedAt: IsoDateTimeSchema.nullable(),
  defaultBranch: z.string().min(1),
  languages: githubLanguagesSchema.nullable(),
  commitCount: count.nullable(),
  commitCountIsLowerBound: z.boolean(),
  lastCommitAt: IsoDateTimeSchema.nullable(),
  latestCommitSha: sha.nullable(),
});
export type GithubRepositoryEvidence = z.infer<
  typeof githubRepositoryEvidenceSchema
>;

export const repositoryExclusionSchema = z.object({
  githubRepositoryId: count.positive(),
  repoFullName: z.string().min(1),
  reason: z.enum([
    "fork",
    "empty_repository",
    "starter_template",
    "scan_cap",
    "duplicate_tree",
  ]),
  provenance: z.object({
    repoUrl: HttpUrlSchema,
    defaultBranch: z.string().optional(),
    commitSha: sha.optional(),
    treeSha: sha.optional(),
    files: z.array(z.object({ path: z.string(), blobSha: sha })).optional(),
  }),
  deduplicationKey: z.string().optional(),
  duplicateOf: z.string().optional(),
});
export type RepositoryExclusion = z.infer<typeof repositoryExclusionSchema>;

export function repositoryIdentity(repo: GithubRepository) {
  const repoFullName = `${repo.owner.login}/${repo.name}`;
  return {
    githubRepositoryId: repo.id,
    repoFullName,
    repoUrl: `https://github.com/${repoFullName}`,
  };
}

const issueSchema = z.object({
  stage: z.enum(["repositories", "languages", "commits"]),
  page: count.positive().optional(),
  repoFullName: z.string().optional(),
  reason: PlatformFailureReasonSchema,
  status: z.number().int().min(100).max(599),
  retryAt: IsoDateTimeSchema.optional(),
});
export type GithubCollectionIssue = z.infer<typeof issueSchema>;

export const githubMetricsSchema = z.object({
  handle: githubHandleSchema,
  profileUrl: HttpUrlSchema,
  profileCreatedAt: IsoDateTimeSchema,
  followers: count,
  following: count,
  publicRepositoryCount: count,
  eligibleRepositoryCount: count,
  repositoryListingComplete: z.boolean(),
  languages: githubLanguagesSchema.nullable(),
  languagesComplete: z.boolean(),
  commitCount: count.nullable(),
  commitCountIsLowerBound: z.boolean(),
  repositories: githubRepositoryEvidenceSchema.array(),
  repositoryScan: z
    .object({
      limit: count,
      attemptedCount: count,
      evidenceCount: count,
      exclusions: repositoryExclusionSchema.array(),
    })
    .optional(),
  issues: issueSchema.array(),
  provenance: z.object({
    source: z.literal("github_rest"),
    profileEndpoint: HttpUrlSchema,
    repositoriesEndpoint: HttpUrlSchema,
    commitScope: z.literal(
      "candidate-authored commits reachable from each default branch",
    ),
  }),
});
