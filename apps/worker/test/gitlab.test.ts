import { it, expect, vi } from "vitest";
import { collectGitlab, rootTree } from "../src/collectors/gitlab";
import {
  preparePlatforms,
  type ScoringEvidence,
} from "../src/scoring/evidence";
import { prepareRepositories } from "../src/scoring/repositories";

const input = {
  handle: "dev",
  candidateProfileId: "candidate",
  collectionRunId: "run",
};
it.each([
  [429, "rate_limited"],
  [503, "http_error"],
  [404, "not_found"],
] as const)("fails closed on GitLab %i", async (status, reason) => {
  await expect(
    collectGitlab(
      input,
      async () =>
        new Response(null, { status, headers: { "retry-after": "5" } }),
    ),
  ).rejects.toMatchObject({ status, reason });
});
it("rejects a reassigned username and malformed provider data", async () => {
  await expect(
    collectGitlab(input, async () =>
      Response.json([{ id: 1, username: "other" }]),
    ),
  ).rejects.toMatchObject({ reason: "invalid_response" });
});
it("follows bounded project pages and ignores non-public projects", async () => {
  const p = {
    id: 1,
    path: "demo",
    path_with_namespace: "dev/demo",
    visibility: "private",
    owner: { id: 1 },
    default_branch: "main",
    star_count: 0,
    forks_count: 0,
    description: null,
    last_activity_at: new Date().toISOString(),
  };
  const fetcher = vi.fn<typeof fetch>(async (url) =>
    Response.json(
      String(url).includes("username=")
        ? [{ id: 1, username: "dev" }]
        : String(url).endsWith("page=1")
          ? Array(100).fill(p)
          : [],
    ),
  );
  expect((await collectGitlab(input, fetcher)).repositories).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("deduplicates GitLab and GitHub repositories by Git tree even under different names", () => {
  const sha = rootTree([
    {
      id: "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391",
      type: "blob",
      path: "file",
      mode: "100644",
    },
  ]);
  expect(sha).toBe("df2b8fc99e1c1d4dbc0a854d9f72157f1d6ea078");
  const repo = (host: string, name: string) => ({
    ...input,
    id: host,
    repoFullName: name,
    repoUrl: "https://" + host + ".com/" + name,
    isFork: false,
    qualityScore: 55,
    commitCount: 11,
    detectedSignals: { provenance: { treeSha: sha } },
  });
  const evidence = {
    ...input,
    repositories: [repo("github", "dev/first"), repo("gitlab", "other/second")],
  } as unknown as ScoringEvidence;
  const platforms = preparePlatforms(evidence);
  platforms.gitlabExpected = true;
  platforms.gitlabMetrics = {
    handle: "other",
    repositoryListingComplete: true,
    eligibleRepositoryCount: 1,
    repositoryScan: { exclusions: [] },
    repositories: [{ repoFullName: "other/second", commitCount: null }],
    provenance: { source: "gitlab_rest" },
  } as typeof platforms.gitlabMetrics;
  expect(
    prepareRepositories(
      { ...evidence, repositories: evidence.repositories?.slice(1) },
      platforms,
    ).repositories,
  ).toHaveLength(1);
  expect(
    prepareRepositories(evidence, platforms).repositories.map(
      (r) => r.repoFullName,
    ),
  ).toEqual(["dev/first"]);
});
it("aborts a stalled GitLab request without retaining the response", async () => {
  vi.useFakeTimers();
  try {
    const result = expect(
      collectGitlab(
        input,
        async (_url, init) =>
          new Promise((_resolve, reject) =>
            init!.signal!.addEventListener("abort", () =>
              reject(new Error("aborted")),
            ),
          ),
      ),
    ).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(10001);
    await result;
  } finally {
    vi.useRealTimers();
  }
});
