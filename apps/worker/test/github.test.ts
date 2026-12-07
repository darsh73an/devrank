import { createHash } from "node:crypto";
import {
  PlatformSnapshotSchema,
  RepositoryEvidenceSchema,
} from "@devrank/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  createGithubCollector,
  GithubRequestError,
} from "../src/collectors/github";
import { createGithubClient } from "../src/collectors/github/client";
import {
  githubMetricsSchema,
  githubRepositoryEvidenceSchema,
} from "../src/collectors/github/schemas";
import { evaluateComponents } from "../src/scoring";

const date = "2026-11-28T00:00:00.000Z";
const input = {
  handle: "dev",
  candidateProfileId: "candidate_1",
  collectionRunId: "run_1",
};
const profile = {
  login: "Dev",
  name: "Developer",
  public_repos: 6,
  followers: 4,
  following: 1,
  created_at: date,
};
const repo = {
  id: 1,
  name: "service",
  owner: { login: "Dev" },
  private: false,
  visibility: "public",
  fork: false,
  size: 64,
  description: "A service",
  language: "TypeScript",
  stargazers_count: 3,
  forks_count: 1,
  pushed_at: date,
  default_branch: "feature/default",
};
const commit = {
  sha: "a".repeat(40),
  commit: {
    author: { date, email: "private@example.test" },
    message: "unused",
  },
};
const treeSha = "b".repeat(40);
const head = { sha: "c".repeat(40), commit: { tree: { sha: treeSha } } };

function fileFixture(path: string, text: string) {
  const body = Buffer.from(text);
  const sha = createHash("sha1")
    .update(`blob ${body.length}\0`)
    .update(body)
    .digest("hex");
  return {
    entry: { path, mode: "100644", type: "blob", sha, size: body.length },
    blob: {
      sha,
      size: body.length,
      encoding: "base64",
      content: body.toString("base64"),
    },
  };
}

function collector(fetchHttp: typeof fetch) {
  return createGithubCollector({
    fetch: fetchHttp,
    serverToken: "",
    now: () => new Date(date),
    createId: () => "snapshot_1",
    sleep: async () => {},
  });
}

function listLink(page: number) {
  return {
    link: `<https://api.github.com/user/42/repos?page=${page}>; rel="next"`,
  };
}

type ProjectFixture = Pick<typeof repo, "id" | "name"> & {
  files: Record<string, string>;
  size?: number;
  pushedAt?: string | null;
  treeSha?: string;
  commitUnavailable?: boolean;
  history?: ReturnType<typeof historyFixture>;
  historyPartial?: boolean;
  historyUnavailable?: boolean;
  isTemplate?: boolean;
  truncated?: boolean;
};

function historyFixture(distinct: boolean) {
  return Array.from({ length: 6 }, (_, index) => ({
    ...commit,
    sha: String(index + 1).repeat(40),
    commit: {
      ...commit.commit,
      tree: { sha: distinct ? String(index + 1).repeat(40) : treeSha },
    },
    parents: index === 5 ? [] : [{ sha: String(index + 2).repeat(40) }],
  }));
}

function projectFetch(projects: ProjectFixture[]) {
  return vi.fn<typeof fetch>(async (url) => {
    const { pathname, searchParams } = new URL(String(url));
    if (pathname === "/users/dev")
      return Response.json({ ...profile, public_repos: projects.length });
    if (pathname === "/users/Dev/repos")
      return Response.json(
        projects.map((project) => ({
          ...repo,
          id: project.id,
          name: project.name,
          size: project.size ?? repo.size,
          is_template: project.isTemplate,
          pushed_at: project.pushedAt === undefined ? date : project.pushedAt,
        })),
      );
    const match = /^\/repos\/Dev\/([^/]+)\/(.+)$/.exec(pathname);
    const project = projects.find(({ name }) => name === match?.[1]);
    if (!project || !match) throw new Error("Unexpected fixture endpoint");
    const path = match[2];
    const hash = project.treeSha ?? project.id.toString(16).padStart(40, "0");
    const files = Object.entries(project.files).map(([path, body]) =>
      fileFixture(path, body),
    );
    if (path === "languages") return Response.json({ TypeScript: 20 });
    if (path === "commits") {
      if (project.commitUnavailable) return new Response(null, { status: 404 });
      const history = project.history;
      if (!history) return Response.json([commit]);
      if (searchParams.get("per_page") === "12") {
        if (project.historyUnavailable)
          return new Response(null, { status: 404 });
        return Response.json(history, {
          headers: project.historyPartial ? { link: listLink(2).link } : {},
        });
      }
      return Response.json([history[0]], {
        headers: {
          link: `<https://api.github.com/repos/Dev/${project.name}/commits?page=6>; rel="last"`,
        },
      });
    }
    if (path.startsWith("commits/"))
      return Response.json({
        sha: (project.id + 100).toString(16).padStart(40, "0"),
        commit: { tree: { sha: hash } },
      });
    if (path === `git/trees/${hash}`)
      return Response.json({
        sha: hash,
        truncated: project.truncated ?? false,
        tree: files.map(({ entry }) => entry),
      });
    const file = files.find(({ entry }) => path === `git/blobs/${entry.sha}`);
    if (file) return Response.json(file.blob);
    throw new Error("Unexpected fixture endpoint");
  });
}

describe("GitHub collector", () => {
  it("excludes confirmed empty and starter-only trees while preserving a tiny repository and a monorepo", async () => {
    const projects = [
      { id: 1, name: "old-branch", files: {} },
      {
        id: 2,
        name: "candidate-project",
        files: {
          "package.json":
            '{"dependencies":{"react":"^19"},"scripts":{"dev":"vite"}}',
          "src/App.jsx":
            "export default function App() { return <h1>Hello World!</h1>; }",
          "README.md": "# Starter Template",
        },
      },
      {
        id: 3,
        name: "starter-kit",
        size: 0,
        files: { "multiply.ts": "export const twice = (n: number) => n * 2;" },
      },
      {
        id: 4,
        name: "workspaces",
        files: {
          "package.json": '{"workspaces":["apps/*"]}',
          "apps/ui/src/index.ts": 'console.log("Hello World!");',
          "apps/api/src/index.ts": 'router.get("/projects", projects);',
        },
      },
    ];
    const result = await collector(projectFetch(projects))(input);
    expect(
      result.repositoryScans.map(({ evidence }) => evidence?.repoFullName),
    ).toEqual(["Dev/starter-kit", "Dev/workspaces"]);
    expect(result.repositoryScans[1].detectedSignals).toMatchObject({
      isMonorepo: true,
      hasApiRoutes: true,
    });
    expect(result.repositoryScan).toMatchObject({
      attemptedCount: 4,
      evidenceCount: 2,
      exclusions: [
        {
          repoFullName: "Dev/old-branch",
          reason: "empty_repository",
          provenance: { treeSha: expect.any(String) },
        },
        {
          repoFullName: "Dev/candidate-project",
          reason: "starter_template",
          provenance: {
            files: [{ path: "README.md" }, { path: "src/App.jsx" }],
          },
        },
      ],
    });
    for (const { evidence } of result.repositoryScans)
      expect(RepositoryEvidenceSchema.parse(evidence)).toEqual(evidence);
  });

  it("flags only positively identified stubs and preserves well-documented, generated, unknown and partial small projects", async () => {
    const stub = { "src/main.ts": 'console.log("demo");' };
    const result = await collector(
      projectFetch([
        { id: 1, name: "stub", files: stub },
        {
          id: 2,
          name: "documented",
          files: {
            ...stub,
            "README.md":
              "# Status tool\nPrints the configured status during startup.",
          },
        },
        {
          id: 3,
          name: "unknown",
          files: {
            ...stub,
            "main.c": "int main(void) { return actual_work(); }",
          },
        },
        { id: 4, name: "partial", files: stub, truncated: true },
        {
          id: 5,
          name: "small-template",
          isTemplate: true,
          files: { "math.ts": "export const twice = (n: number) => n * 2;" },
        },
        {
          id: 6,
          name: "generated",
          files: { "src/main.ts": '// @generated\nconsole.log("demo");' },
        },
        {
          id: 7,
          name: "manifest-only",
          files: { "package.json": '{"name":"demo","scripts":{"dev":"vite"}}' },
        },
      ]),
    )(input);
    expect(
      result.repositoryScans.map(
        ({ detectedSignals }) => detectedSignals.qualityFlags,
      ),
    ).toEqual([
      [
        {
          kind: "trivial_implementation",
          files: [
            {
              path: "src/main.ts",
              blobSha: expect.stringMatching(/^[a-f0-9]{40}$/),
            },
          ],
        },
      ],
      undefined,
      undefined,
      undefined,
      [{ kind: "template_enabled" }],
      undefined,
      [
        {
          kind: "trivial_implementation",
          files: [{ path: "package.json", blobSha: expect.any(String) }],
        },
      ],
    ]);
    expect(
      result.repositoryScans[0].evidence?.detectedSignals.qualityFlags,
    ).toEqual(result.repositoryScans[0].detectedSignals.qualityFlags);
  });

  it("flags repeated blobs and shared source across distinct trees without counting exact copies", async () => {
    const modules = ["first", "second", "third"].map(
      (name) =>
        `export function ${name}(records) { return records.filter(record => record.active).map(record => record.amount); }`,
    );
    const files = Object.fromEntries(
      modules.map((code, index) => [`src/module-${index}.ts`, code]),
    );
    const result = await collector(
      projectFetch([
        { id: 1, name: "original", files },
        { id: 2, name: "exact-copy", treeSha: "1".padStart(40, "0"), files },
        {
          id: 3,
          name: "renamed",
          files: Object.fromEntries(
            modules.map((code, index) => [`lib/renamed-${index}.ts`, code]),
          ),
        },
        {
          id: 4,
          name: "variant",
          files: {
            ...files,
            "README.md": "# Variant\nShares the same modules.",
          },
        },
        {
          id: 5,
          name: "repeated",
          files: Object.fromEntries(
            Array.from({ length: 5 }, (_, index) => [
              `src/copy-${index}.ts`,
              modules[0],
            ]),
          ),
        },
        { id: 6, name: "truncated", files, truncated: true },
      ]),
    )(input);
    expect(result.repositoryScan.exclusions).toMatchObject([
      {
        reason: "duplicate_tree",
        repoFullName: "Dev/exact-copy",
        duplicateOf: "Dev/original",
      },
    ]);
    const flags = Object.fromEntries(
      result.repositoryScans.map(({ repoFullName, detectedSignals }) => [
        repoFullName,
        detectedSignals.qualityFlags,
      ]),
    );
    expect(flags["Dev/renamed"]).toMatchObject([
      {
        kind: "shared_source",
        sourceBlobs: 3,
        matchingRepositories: 3,
        relatedRepositories: ["Dev/original", "Dev/variant"],
        files: expect.arrayContaining([
          { path: "lib/renamed-0.ts", blobSha: expect.any(String) },
        ]),
      },
    ]);
    expect(flags["Dev/repeated"]).toMatchObject([
      {
        kind: "repetitive_source",
        sourceFiles: 5,
        matchingFiles: 5,
      },
    ]);
    expect(flags["Dev/truncated"]).toBeUndefined();
  });

  it.each([
    {
      distinct: false,
      partial: false,
      unavailable: false,
      flag: true,
      score: 12.6,
    },
    {
      distinct: false,
      partial: true,
      unavailable: false,
      flag: true,
      score: 16.8,
    },
    {
      distinct: true,
      partial: false,
      unavailable: false,
      flag: false,
      score: 16.8,
    },
    {
      distinct: false,
      partial: false,
      unavailable: true,
      flag: false,
      score: 16.8,
    },
  ])(
    "uses pinned parent/tree evidence for activity with history case %j",
    async ({ distinct, partial, unavailable, flag, score }) => {
      const fetchHttp = projectFetch([
        {
          id: 1,
          name: "project",
          files: {
            "src/server.ts": 'router.get("/projects", projects);',
            "README.md": "# Projects\nBrowse the project index.",
            "test/projects.test.ts": "expect(projects).toHaveLength(2);",
          },
          history: historyFixture(distinct),
          historyPartial: partial,
          historyUnavailable: unavailable,
        },
      ]);
      const github = await collector(fetchHttp)(input);
      const [scan] = github.repositoryScans;
      const flags = scan.detectedSignals.qualityFlags;
      if (flag)
        expect(flags).toMatchObject([
          {
            kind: "limited_commit_diversity",
            comparedPairs: 5,
            unchangedPairs: 5,
            completeAuthoredChain: !partial,
          },
        ]);
      else expect(flags).toBeUndefined();
      const historyRequest = fetchHttp.mock.calls
        .map(([url]) => new URL(String(url)))
        .find((url) => url.searchParams.get("per_page") === "12");
      expect(historyRequest?.searchParams.get("sha")).toBe(
        (101).toString(16).padStart(40, "0"),
      );
      expect(historyRequest?.searchParams.get("author")).toBe("Dev");
      const result = evaluateComponents("sde", {
        candidateProfileId: input.candidateProfileId,
        collectionRunId: input.collectionRunId,
        github,
      });
      expect(result.scoringVersion).toBe(2);
      expect(
        result.components.find(({ key }) => key === "githubActivity")?.score,
      ).toBe(score);
    },
  );

  it("caps per-candidate inspections by push time and GitHub ID regardless of listing order", async () => {
    const projects = [
      {
        id: 1,
        name: "oldest",
        pushedAt: null,
        files: { "old.ts": "export const old = 0;" },
      },
      {
        id: 3,
        name: "higher-id",
        files: { "other.ts": "export const other = 1;" },
      },
      { id: 2, name: "lower-id", files: { "tie.ts": "export const tie = 2;" } },
      {
        id: 4,
        name: "newest",
        pushedAt: "2026-11-29T00:00:00.000Z",
        files: { "new.ts": "export const newest = 3;" },
      },
    ];
    const fetchHttp = projectFetch(projects);
    const collect = createGithubCollector({
      fetch: fetchHttp,
      repositoryScanLimit: 2,
      serverToken: "",
      now: () => new Date(date),
      createId: () => "snapshot_1",
    });
    const first = await collect(input);
    expect(first.repositories.map(({ repoFullName }) => repoFullName)).toEqual([
      "Dev/newest",
      "Dev/lower-id",
    ]);
    expect(first.snapshot.normalizedMetrics).toMatchObject({
      eligibleRepositoryCount: 4,
      repositoryListingComplete: true,
      languagesComplete: false,
      commitCountIsLowerBound: true,
      repositoryScan: {
        limit: 2,
        attemptedCount: 2,
        exclusions: [
          { repoFullName: "Dev/higher-id", reason: "scan_cap" },
          { repoFullName: "Dev/oldest", reason: "scan_cap" },
        ],
      },
    });
    expect(
      fetchHttp.mock.calls.map(([url]) => String(url)).join("\n"),
    ).not.toMatch(/\/repos\/Dev\/(?:higher-id|oldest)\//);
    projects.reverse();
    expect(await collect(input)).toEqual(first);
    const second = await collect({
      ...input,
      candidateProfileId: "candidate_2",
      repositoryScanLimit: 0,
    });
    expect(second.repositoryScans).toEqual([]);
    expect(second.snapshot.normalizedMetrics).toMatchObject({
      languages: null,
      commitCount: null,
      repositoryScan: { limit: 0, attemptedCount: 0 },
    });
  });

  it("keeps one evidence record per exact tree with a stable scoped ID and excludes duplicate blob requests", async () => {
    const files = { "src/project.ts": 'router.get("/projects", handler);' };
    const projects = [
      { id: 3, name: "copy", treeSha, files },
      { id: 2, name: "original", treeSha, files },
      {
        id: 4,
        name: "with-changes",
        files: {
          ...files,
          "README.md": "# Project\nAdds an independent change.",
        },
      },
    ];
    const fetchHttp = projectFetch(projects);
    const collect = collector(fetchHttp);
    const first = await collect(input);
    const original = RepositoryEvidenceSchema.parse(
      first.repositoryScans[0].evidence,
    );
    expect(original.detectedSignals).toMatchObject({
      deduplicationKey: `github-tree:${treeSha}`,
    });
    expect(
      first.repositoryScans.map(({ repoFullName }) => repoFullName),
    ).toEqual(["Dev/original", "Dev/with-changes"]);
    expect(first.repositoryScan).toMatchObject({
      evidenceCount: 2,
      exclusions: [
        {
          repoFullName: "Dev/copy",
          reason: "duplicate_tree",
          duplicateOf: "Dev/original",
          deduplicationKey: `github-tree:${treeSha}`,
          provenance: { treeSha, commitSha: expect.any(String) },
        },
      ],
    });
    expect(
      fetchHttp.mock.calls.map(([url]) => String(url)).join("\n"),
    ).not.toContain("/repos/Dev/copy/git/");
    expect((await collect(input)).repositoryScans[0].evidence?.id).toBe(
      original.id,
    );
    expect(
      (await collect({ ...input, collectionRunId: "run_2" })).repositoryScans[0]
        .evidence?.id,
    ).not.toBe(original.id);
  });

  it("lets a later matching tree supply evidence when the earlier repository could not", async () => {
    const files = {
      "src/project.ts": 'router.get("/projects", handler);',
      "src/project.test.ts": "expect(findProject()).toEqual(project);",
    };
    const result = await collector(
      projectFetch([
        {
          id: 2,
          name: "missing-metadata",
          treeSha,
          files,
          commitUnavailable: true,
        },
        { id: 3, name: "usable-copy", treeSha, files },
      ]),
    )(input);
    expect(result.repositoryScans).toMatchObject([
      { repoFullName: "Dev/missing-metadata", evidence: null },
      {
        repoFullName: "Dev/usable-copy",
        evidence: { repoFullName: "Dev/usable-copy" },
      },
    ]);
    expect(result.repositoryScan).toMatchObject({
      evidenceCount: 1,
      exclusions: [],
    });
    const score = evaluateComponents("backend", { ...input, github: result });
    expect(score.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "projectDepth", score: 18 }),
        expect.objectContaining({ key: "githubActivity", score: 2.8 }),
      ]),
    );
  });

  it("normalizes REST evidence, follows every repository page and excludes forks and non-public or unowned repos", async () => {
    const manifest = fileFixture(
      "package.json",
      '{"dependencies":{"express":"^5"}}',
    );
    const fetchHttp = vi.fn<typeof fetch>(async (url, init) => {
      const { origin, pathname, searchParams } = new URL(String(url));
      expect(origin).toBe("https://api.github.com");
      expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer fixture-oauth",
      );
      if (pathname === "/users/dev")
        return Response.json({ ...profile, credentials: "fixture-oauth" });
      if (pathname === "/users/Dev/repos") {
        expect(searchParams.get("type")).toBe("owner");
        const page = Number(searchParams.get("page"));
        if (page === 1)
          return Response.json(
            [
              { ...repo, id: 2, name: "fork", fork: true },
              { ...repo, id: 3, name: "private", private: true },
              { ...repo, id: 4, name: "internal", visibility: "internal" },
              { ...repo, id: 5, name: "unowned", owner: { login: "Other" } },
            ],
            { headers: listLink(2) },
          );
        if (page <= 3)
          return Response.json([], { headers: listLink(page + 1) });
        return Response.json([
          repo,
          repo,
          { ...repo, id: 6, name: "hello-world", size: 0 },
        ]);
      }
      if (pathname === "/repos/Dev/service/languages")
        return Response.json({ TypeScript: 1024 });
      if (pathname === "/repos/Dev/service/commits") {
        if (searchParams.get("per_page") === "12") {
          expect(searchParams.get("sha")).toBe(head.sha);
          return Response.json([]);
        }
        expect(Object.fromEntries(searchParams)).toEqual({
          sha: "feature/default",
          author: "Dev",
          per_page: "1",
        });
        return Response.json([commit], {
          headers: {
            link: '<https://api.github.com/repositories/1/commits?page=8>; rel="last"',
          },
        });
      }
      if (pathname === "/repos/Dev/hello-world/languages")
        return Response.json({});
      if (pathname === "/repos/Dev/hello-world/commits")
        return new Response(null, { status: 409 });
      if (pathname === "/repos/Dev/service/commits/heads%2Ffeature%2Fdefault") {
        expect(searchParams.get("per_page")).toBe("1");
        return Response.json(head);
      }
      if (pathname === `/repos/Dev/service/git/trees/${treeSha}`) {
        expect(searchParams.get("recursive")).toBe("1");
        return Response.json({
          sha: treeSha,
          truncated: false,
          tree: [manifest.entry],
        });
      }
      if (pathname === `/repos/Dev/service/git/blobs/${manifest.entry.sha}`)
        return Response.json(manifest.blob);
      if (
        pathname === "/repos/Dev/hello-world/commits/heads%2Ffeature%2Fdefault"
      )
        return new Response(null, { status: 409 });
      throw new Error("Unexpected fixture endpoint");
    });
    const { snapshot, repositories, repositoryScans, repositoryScan } =
      await collector(fetchHttp)({
        ...input,
        userToken: "fixture-oauth",
      });
    expect(PlatformSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(githubMetricsSchema.parse(snapshot.normalizedMetrics)).toEqual(
      snapshot.normalizedMetrics,
    );
    expect(githubRepositoryEvidenceSchema.array().parse(repositories)).toEqual(
      repositories,
    );
    expect(snapshot).toMatchObject({
      candidateProfileId: "candidate_1",
      collectionRunId: "run_1",
      platform: "github",
      collectionMethod: "auto_fetched",
      fetchedAt: date,
      normalizedMetrics: {
        handle: "Dev",
        eligibleRepositoryCount: 2,
        repositoryListingComplete: true,
        languages: { TypeScript: 1024 },
        languagesComplete: true,
        commitCount: 8,
        commitCountIsLowerBound: false,
        issues: [],
        provenance: {
          source: "github_rest",
          profileEndpoint: "https://api.github.com/users/dev",
        },
      },
    });
    expect(repositories).toMatchObject([
      {
        repoFullName: "Dev/service",
        repoUrl: "https://github.com/Dev/service",
        commitCount: 8,
        latestCommitSha: commit.sha,
        lastCommitAt: date,
      },
      { repoFullName: "Dev/hello-world", commitCount: 0, lastCommitAt: null },
    ]);
    const evidence = RepositoryEvidenceSchema.array().parse(
      repositoryScans.map((scan) => scan.evidence),
    );
    expect(evidence).toMatchObject([
      {
        repoFullName: "Dev/service",
        commitCount: 8,
        qualityScore: 4,
        detectedSignals: {
          backendFrameworks: ["Express"],
          scanStatus: "complete",
          provenance: {
            commitSha: head.sha,
            treeSha,
            files: [{ path: "package.json", blobSha: manifest.entry.sha }],
          },
        },
      },
    ]);
    expect(repositoryScan).toMatchObject({
      attemptedCount: 2,
      evidenceCount: 1,
      exclusions: [
        { repoFullName: "Dev/fork", reason: "fork" },
        { repoFullName: "Dev/hello-world", reason: "empty_repository" },
      ],
    });
    expect(fetchHttp).toHaveBeenCalledTimes(14);
    expect(
      JSON.stringify({ snapshot, repositories, repositoryScans }),
    ).not.toMatch(
      /fixture-oauth|private@example|Dev\/(?:private|internal|unowned)/,
    );
  });

  it("returns a complete zero snapshot for an empty account without credentials", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...profile, public_repos: 0 }))
      .mockResolvedValueOnce(Response.json([]));
    const { snapshot, repositories } = await collector(fetchHttp)(input);
    expect(repositories).toEqual([]);
    expect(snapshot.normalizedMetrics).toMatchObject({
      eligibleRepositoryCount: 0,
      repositoryListingComplete: true,
      commitCount: 0,
      languages: {},
      issues: [],
    });
    expect(
      new Headers(fetchHttp.mock.calls[0][1]?.headers).has("authorization"),
    ).toBe(false);
  });

  it("returns a sanitized 404 for a missing user", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ message: "secret" }, { status: 404 }));
    await expect(collector(fetchHttp)(input)).rejects.toMatchObject({
      name: "GithubRequestError",
      status: 404,
      message: "GitHub request failed (http_error, HTTP 404)",
    });
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it.each([
    () => new Response("<html>upstream failure</html>"),
    () => Response.json({ ...profile, public_repos: "broken" }),
    () => Response.json({ ...profile, login: "other" }),
  ])(
    "rejects invalid profile payloads before listing repositories",
    async (response) => {
      const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(response());
      await expect(collector(fetchHttp)(input)).rejects.toMatchObject({
        reason: "invalid_response",
      });
      expect(fetchHttp).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves earlier pages and successful endpoint data on remote and validation failures", async () => {
    const manifest = fileFixture(
      "package.json",
      '{"dependencies":{"react":"^19"}}',
    );
    const secondTree = "e".repeat(40);
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(
        Response.json(
          [repo, { ...repo, name: ".." }, { ...repo, id: 2, name: "second" }],
          { headers: listLink(2) },
        ),
      )
      .mockResolvedValueOnce(Response.json({ broken: true }))
      .mockResolvedValueOnce(Response.json({ TypeScript: "broken" }))
      .mockResolvedValueOnce(
        Response.json([commit], {
          headers: {
            link: '<https://api.github.com/repos/Dev/service/commits?page=2>; rel="next"',
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ Go: 100 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(head))
      .mockResolvedValueOnce(
        Response.json({
          sha: treeSha,
          truncated: false,
          tree: [fileFixture("LICENSE", "Project license").entry],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...head, commit: { tree: { sha: secondTree } } }),
      )
      .mockResolvedValueOnce(
        Response.json({
          sha: secondTree,
          truncated: false,
          tree: [manifest.entry],
        }),
      )
      .mockResolvedValueOnce(Response.json(manifest.blob));
    const { snapshot, repositories, repositoryScans } =
      await collector(fetchHttp)(input);
    expect(repositories).toMatchObject([
      {
        repoFullName: "Dev/service",
        languages: null,
        commitCount: 1,
        commitCountIsLowerBound: true,
      },
      { repoFullName: "Dev/second", languages: { Go: 100 }, commitCount: null },
    ]);
    expect(snapshot.normalizedMetrics).toMatchObject({
      repositoryListingComplete: false,
      languages: { Go: 100 },
      languagesComplete: false,
      commitCount: 1,
      commitCountIsLowerBound: true,
      issues: [
        { stage: "repositories", page: 1, reason: "invalid_response" },
        { stage: "repositories", page: 2, reason: "invalid_response" },
        {
          stage: "languages",
          repoFullName: "Dev/service",
          reason: "invalid_response",
        },
        { stage: "commits", repoFullName: "Dev/second", status: 404 },
      ],
    });
    expect(repositoryScans).toMatchObject([
      {
        evidence: {
          commitCount: 1,
          detectedSignals: { commitCountIsLowerBound: true },
        },
      },
      {
        evidence: null,
        detectedSignals: {
          scanStatus: "complete",
          frontendFrameworks: ["React"],
          issues: [{ stage: "metadata", reason: "commit_count_unavailable" }],
        },
      },
    ]);
  });

  it.each([
    { sha: treeSha, truncated: "false", tree: [] },
    { sha: "d".repeat(40), truncated: false, tree: [] },
    {
      sha: treeSha,
      truncated: false,
      tree: [fileFixture("../package.json", "{}").entry],
    },
  ])(
    "reports an invalid inventory as unavailable without producing a zero evidence record",
    async (tree) => {
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json(profile))
        .mockResolvedValueOnce(Response.json([repo]))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json([commit]))
        .mockResolvedValueOnce(Response.json(head))
        .mockResolvedValueOnce(Response.json(tree));
      const { repositoryScans } = await collector(fetchHttp)(input);
      expect(repositoryScans).toMatchObject([
        {
          evidence: null,
          qualityScore: null,
          detectedSignals: {
            scanStatus: "unavailable",
            signalAvailability: {
              readme: "unavailable",
              unit_tests: "unavailable",
            },
            issues: [{ stage: "tree", reason: "invalid_response" }],
          },
        },
      ]);
      expect(fetchHttp).toHaveBeenCalledTimes(6);
    },
  );

  it("reports malformed blobs without losing other evidence and skips symlinks", async () => {
    const test = fileFixture(
      "test/project.test.ts",
      "expect(project()).toBeDefined();",
    );
    const manifest = fileFixture(
      "package.json",
      '{"dependencies":{"next":"^15"}}',
    );
    const symlink = {
      ...fileFixture("Dockerfile", "./elsewhere").entry,
      mode: "120000",
    };
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(Response.json([repo]))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json([commit]))
      .mockResolvedValueOnce(Response.json(head))
      .mockResolvedValueOnce(
        Response.json({
          sha: treeSha,
          truncated: false,
          tree: [test.entry, manifest.entry, symlink],
        }),
      )
      .mockResolvedValueOnce(Response.json(manifest.blob))
      .mockResolvedValueOnce(
        Response.json({
          ...test.blob,
          content: Buffer.alloc(test.blob.size, 97).toString("base64"),
        }),
      );
    const { repositoryScans } = await collector(fetchHttp)(input);
    const [scan] = repositoryScans;
    expect(RepositoryEvidenceSchema.parse(scan.evidence)).toEqual(
      scan.evidence,
    );
    expect(scan).toMatchObject({
      qualityScore: 4,
      detectedSignals: {
        frontendFrameworks: ["Next.js"],
        scanStatus: "partial",
        qualityScoreIsLowerBound: true,
        signalAvailability: {
          dockerfile: "missing",
          unit_tests: "unavailable",
        },
        issues: [
          { stage: "blob", reason: "invalid_response", path: test.entry.path },
        ],
      },
    });
    expect(fetchHttp).toHaveBeenCalledTimes(8);
  });

  it.each([
    '<https://elsewhere.example/repos?page=2>; rel="next"',
    '<https://api.github.com/users/Dev/repos?page=1>; rel="next"',
  ])("stops on an unsafe or looping pagination link", async (link) => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(Response.json([], { headers: { link } }));
    const { snapshot } = await collector(fetchHttp)(input);
    expect(snapshot.normalizedMetrics).toMatchObject({
      repositoryListingComplete: false,
      commitCount: null,
      languages: null,
      issues: [{ stage: "repositories", page: 1, reason: "invalid_response" }],
    });
    expect(fetchHttp).toHaveBeenCalledTimes(2);
  });
});

describe("GitHub request retry policy", () => {
  it.each([401, 403])(
    "uses the environment token after OAuth rejection or primary exhaustion (%s)",
    async (status) => {
      vi.stubEnv("GITHUB_TOKEN", "fixture-server");
      try {
        const fetchHttp = vi
          .fn<typeof fetch>()
          .mockResolvedValueOnce(
            Response.json(
              {},
              {
                status,
                headers: {
                  "x-ratelimit-remaining": "0",
                  "x-ratelimit-reset": "1800000000",
                },
              },
            ),
          )
          .mockResolvedValueOnce(Response.json({ ok: true }));
        const client = createGithubClient({
          userToken: "fixture-oauth",
          fetch: fetchHttp,
          now: () => new Date(date),
        });
        await expect(client.request("/users/dev")).resolves.toMatchObject({
          data: { ok: true },
        });
        expect(
          fetchHttp.mock.calls.map(([, init]) =>
            new Headers(init?.headers).get("authorization"),
          ),
        ).toEqual(["Bearer fixture-oauth", "Bearer fixture-server"]);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it.each([
    [403, { message: "You have exceeded a secondary rate limit" }, {}, 60_000],
    [429, {}, { "retry-after": "4" }, 4_000],
    [
      403,
      {},
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1760000002" },
      3_000,
    ],
  ])(
    "honors primary and secondary rate-limit responses (%s, %j)",
    async (status, body, headers, delay) => {
      let clock = 1_760_000_000_000;
      const sleep = vi.fn(async (ms: number) => {
        clock += ms;
      });
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json(body, { status, headers }))
        .mockResolvedValueOnce(Response.json({ ok: true }));
      const client = createGithubClient({
        serverToken: "fixture-server",
        fetch: fetchHttp,
        sleep,
        now: () => new Date(clock),
      });
      await expect(client.request("/users/dev")).resolves.toMatchObject({
        data: { ok: true },
      });
      expect(sleep).toHaveBeenCalledExactlyOnceWith(delay);
    },
  );

  it("uses a shared, bounded secondary cooldown and returns the next retry time", async () => {
    const start = new Date(date).getTime();
    let clock = start;
    const sleep = vi.fn(async (ms: number) => {
      clock += ms;
    });
    const fetchHttp = vi.fn<typeof fetch>(async () =>
      Response.json({ message: "secondary rate limit" }, { status: 403 }),
    );
    const client = createGithubClient({
      userToken: "fixture-oauth",
      serverToken: "fixture-server",
      fetch: fetchHttp,
      sleep,
      now: () => new Date(clock),
    });
    await expect(client.request("/users/dev")).rejects.toMatchObject({
      reason: "rate_limited",
      retryAt: new Date(start + 180_000),
    });
    expect(sleep).toHaveBeenCalledExactlyOnceWith(60_000);
    expect(fetchHttp).toHaveBeenCalledTimes(2);
    expect(
      fetchHttp.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("authorization"),
      ),
    ).toEqual(["Bearer fixture-oauth", "Bearer fixture-oauth"]);
  });

  it("proactively honors exhausted primary limits after successful responses", async () => {
    const deadline = new Date(date).getTime() + 120_000;
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json(profile, {
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(deadline / 1000),
        },
      }),
    );
    const client = createGithubClient({
      serverToken: "",
      fetch: fetchHttp,
      now: () => new Date(date),
    });
    await client.request("/users/dev");
    await expect(client.request("/users/dev/repos")).rejects.toMatchObject({
      reason: "rate_limited",
      retryAt: new Date(deadline + 1000),
    });
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it("bounds request timeouts and retries with exponential backoff", async () => {
    vi.useFakeTimers();
    try {
      const sleep = vi.fn(async () => {});
      const fetchHttp = vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new Error("transport details")),
              { once: true },
            );
          }),
      );
      const client = createGithubClient({
        serverToken: "",
        fetch: fetchHttp,
        sleep,
        timeoutMs: 15,
      });
      const result = expect(client.request("/users/dev")).rejects.toMatchObject(
        {
          reason: "timeout",
          message: "GitHub request failed (timeout, HTTP 503)",
        },
      );
      await vi.advanceTimersByTimeAsync(45);
      await result;
      expect(fetchHttp).toHaveBeenCalledTimes(3);
      expect(sleep.mock.calls).toEqual([[1000], [2000]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries network and server errors but does not retry an ordinary forbidden response", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("fixture-server"))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ message: "Forbidden" }, { status: 403 }),
      );
    const sleep = vi.fn(async () => {});
    const client = createGithubClient({
      serverToken: "fixture-server",
      fetch: fetchHttp,
      sleep,
    });
    const result = client.request("/users/dev");
    await expect(result).rejects.toBeInstanceOf(GithubRequestError);
    await expect(result).rejects.toMatchObject({
      status: 403,
      reason: "http_error",
    });
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });
});
