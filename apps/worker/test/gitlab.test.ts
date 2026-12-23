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
it("skips issue-only GitLab projects without treating a missing fork count as zero", async () => {
  const project = {
    id: 7,
    path: "issues",
    path_with_namespace: "dev/issues",
    namespace: { kind: "user", full_path: "dev", id: 27 },
    visibility: "public",
    star_count: 0,
    description: null,
    last_activity_at: new Date().toISOString(),
  };
  const collect = (branch?: string) =>
    collectGitlab(
      input,
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json([{ id: 1, username: "dev" }]))
        .mockResolvedValueOnce(Response.json([project]))
        .mockResolvedValueOnce(
          Response.json({ ...project, default_branch: branch }),
        ),
    );
  const skipped = await collect();
  expect(skipped.snapshot.normalizedMetrics).toMatchObject({
    eligibleRepositoryCount: 0,
    repositoryListingComplete: true,
  });
  expect(skipped.repositoryScans).toEqual([]);
  await expect(collect("main")).rejects.toMatchObject({
    reason: "invalid_response",
  });
});
it("rejects a contradictory listing owner even when user namespaces match", async () => {
  const project = {
    id: 7,
    path_with_namespace: "dev/demo",
    namespace: { kind: "user", full_path: "dev", id: 27 },
  };
  const get = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([{ id: 1, username: "dev" }]))
    .mockResolvedValueOnce(Response.json([{ ...project, owner: { id: 2 } }]))
    .mockResolvedValueOnce(
      Response.json({
        ...project,
        path: "demo",
        visibility: "public",
        default_branch: "main",
        star_count: 0,
        forks_count: 0,
        description: null,
        last_activity_at: new Date().toISOString(),
      }),
    );
  const result = await collectGitlab(input, get);
  expect(get).toHaveBeenCalledTimes(3);
  expect(result.repositories).toEqual([]);
  expect(result.snapshot.normalizedMetrics.repositoryListingComplete).toBe(
    false,
  );
});

it("matches git write-tree for a shared source directory and diverged READMEs", () => {
  // Both projects contain the same src/lib.ts. Recursive descendants must
  // not be encoded a second time in the root tree.
  const tree = (readme: string) =>
    rootTree([
      {
        path: "src",
        type: "tree",
        mode: "040000",
        id: "a6f0626d3881c48b906eb344024f70129fabbee4",
      },
      {
        path: "src/lib.ts",
        type: "blob",
        mode: "100644",
        id: "5dc7a76c9eee231d9f63a3c5fa164578f2756c26",
      },
      { path: "README.md", type: "blob", mode: "100644", id: readme },
    ]);
  expect(tree("b80f0bd60822d4fa4893de455958ef32f6c521bf")).toBe(
    "ea70db6a6c00010739491d1f0d2f3874ffbbdad9",
  );
  expect(tree("eedd89b455ea8f6ae1c18d082189f5f522139f74")).toBe(
    "ba1fbcddf67b466a08a2c100ff99c322b6ed87b7",
  );
});

function crossHostProjects(githubName: string, diverged = false) {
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
    detectedSignals: {
      provenance: {
        treeSha: diverged && host === "gitlab" ? "a".repeat(40) : sha,
      },
    },
  });
  const evidence = {
    ...input,
    repositories: [repo("github", githubName), repo("gitlab", "other/second")],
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
  return { evidence, platforms };
}
it("keeps same-name projects with different trees even with matching metrics", () => {
  const { evidence, platforms } = crossHostProjects("other/second", true);
  expect(
    prepareRepositories(evidence, platforms).repositories.map(
      (r) => r.evidenceId,
    ),
  ).toEqual(["github", "gitlab"]);
});
it("deduplicates GitLab and GitHub repositories by Git tree even under different names", () => {
  const { evidence, platforms } = crossHostProjects("dev/first");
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
