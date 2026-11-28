import { describe, expect, it, vi } from "vitest";
import {
  PlatformSnapshotSchema,
  RepositoryDetectedSignalsSchema,
  RepositoryEvidenceSchema,
} from "@devrank/contracts";
import {
  createGithubCollector,
  GithubRequestError,
} from "../src/collectors/github";
import { createGithubClient } from "../src/collectors/github/client";
import {
  analyzeRepository,
  githubTreeSchema,
} from "../src/collectors/github/repositoryAnalyzer";

const date = "2026-11-28T00:00:00.000Z";
const input = {
  handle: "dev",
  candidateProfileId: "candidate_1",
  collectionRunId: "run_1",
};
const sha = (n: number) => n.toString(16).padStart(40, "0");
const profile = {
  login: "Dev",
  name: "Developer",
  bio: null,
  public_repos: 7,
  followers: 4,
  following: 1,
  created_at: date,
};
const baseRepo = {
  id: 1,
  name: "service",
  owner: { login: "Dev" },
  private: false,
  fork: false,
  size: 64,
  description: "A service",
  language: "TypeScript",
  stargazers_count: 3,
  forks_count: 1,
  pushed_at: date,
  default_branch: "main",
};

function treeFixture(files: Record<string, string>, treeId = 20) {
  const content = new Map<string, string>();
  const entries = Object.entries(files).map(([path, text], index) => {
    const key = sha(index + 1);
    content.set(key, text);
    return {
      path,
      sha: key,
      mode: "100644",
      type: "blob",
      size: Buffer.byteLength(text),
    };
  });
  return {
    tree: githubTreeSchema.parse({
      sha: sha(treeId),
      truncated: false,
      tree: entries,
    }),
    content,
  };
}

const source = [
  "export function listProjects(database: Database) {",
  "  const active = database.projects.filter((project) => project.active);",
  "  return active.sort((first, second) => first.name.localeCompare(second.name));",
  "}",
  "router.get('/projects', async (req, res) => res.json(listProjects(database)));",
].join("\n");
const files = {
  "apps/server/src/project.ts": source,
  "apps/server/test/project.test.ts":
    "it('returns records', () => expect(listProjects(db)).toEqual(projects));",
  "apps/server/test/integration/server.test.ts":
    "it('loads projects', async () => expect(await getProjects()).toHaveLength(1));",
  ".github/workflows/ci.yml":
    "name: ci\njobs:\n  build:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm run lint && npm run typecheck",
  "apps/server/Dockerfile":
    'FROM node:22\nCOPY . /app\nCMD ["node", "server.js"]',
  "README.md": "# DevRank Service\nThis is a sample repository for the test.",
  "docs/architecture.md":
    "# Architecture\nThis section describes the database and service boundaries.",
  "package.json": JSON.stringify({
    workspaces: ["apps/*"],
    dependencies: { express: "1", react: "1", pg: "1" },
  }),
  "apps/server/prisma/schema.prisma": "model Widget { id String @id }",
};

describe("repository analyzer", () => {
  it("extracts engineering signals from real nested source and config", async () => {
    const fixture = treeFixture(files);
    const result = await analyzeRepository(
      "service",
      fixture.tree,
      async (key) => fixture.content.get(key) ?? null,
    );
    expect(result?.qualityScore).toBeGreaterThan(70);
    const signals = RepositoryDetectedSignalsSchema.parse(
      result?.detectedSignals,
    );
    expect(signals).toMatchObject({
      hasTests: true,
      hasUnitTests: true,
      hasIntegrationTests: true,
      hasCi: true,
      hasDocker: true,
      hasLinting: true,
      hasTypeChecking: true,
      hasReadme: true,
      hasArchitectureDocs: true,
      isMonorepo: true,
      hasApiRoutes: true,
      hasDatabaseEvidence: true,
      frontendFrameworks: ["React"],
      backendFrameworks: ["Express"],
      databases: ["PostgreSQL", "Prisma"],
    });
  });

  it("ignores placeholder tests, empty workflow steps, and comment-only Docker files", async () => {
    const fixture = treeFixture({
      "src/service.ts": source,
      "test/fake.test.ts":
        "// it('passes', () => expect(false).toBe(false));\nexport const example = true;",
      ".github/workflows/ci.yml": "name: CI\njobs:\n  test:\n    steps:",
      Dockerfile: "# FROM node:22\n# RUN npm test",
      "vendor/project.test.ts": "it('passes', () => expect(true).toBe(true));",
    });
    const result = await analyzeRepository(
      "service",
      fixture.tree,
      async (key) => fixture.content.get(key) ?? null,
    );
    expect(result?.detectedSignals).toMatchObject({
      hasTests: false,
      hasCi: false,
      hasDocker: false,
    });
  });

  it("skips empty, trivial, known scaffold, or truncated repositories", async () => {
    const fixture = treeFixture({
      "src/main.js": 'console.log("Hello world");',
      "README.md": "# Example",
    });
    const read = vi.fn(async (key: string) => fixture.content.get(key) ?? null);
    expect(
      await analyzeRepository("hello-world", fixture.tree, read),
    ).toBeNull();
    expect(
      await analyzeRepository(
        "truncated",
        { ...fixture.tree, truncated: true },
        read,
      ),
    ).toBeNull();
    expect(
      await analyzeRepository("empty", { ...fixture.tree, tree: [] }, read),
    ).toBeNull();
    expect(await analyzeRepository("test-repo", fixture.tree, read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});

function collectorFixture() {
  const fixture = treeFixture(files);
  const toy = treeFixture(
    { "README.md": "A toy project with no source files." },
    21,
  );
  const fetchHttp = vi.fn<typeof fetch>(async (url, init) => {
    const requestUrl = new URL(String(url));
    expect(requestUrl.origin).toBe("https://api.github.com");
    const { pathname, searchParams } = requestUrl;
    if (pathname === "/users/dev") return Response.json(profile);
    if (pathname === "/users/Dev/repos") {
      expect(searchParams.get("sort")).toBe("pushed");
      return searchParams.get("page") === "1"
        ? Response.json(
            [
              { ...baseRepo, id: 2, name: "fork", fork: true },
              { ...baseRepo, id: 3, name: "private", private: true },
              { ...baseRepo, id: 4, name: "empty", size: 0 },
              { ...baseRepo, id: 5, name: "toy" },
            ],
            {
              headers: {
                link: '<https://api.github.com/users/Dev/repos?page=2>; rel="next"',
              },
            },
          )
        : Response.json([
            baseRepo,
            baseRepo,
            { ...baseRepo, id: 6, name: "duplicate" },
            { ...baseRepo, id: 7, name: "over-cap" },
          ]);
    }
    if (pathname.endsWith("/git/trees/main")) {
      return Response.json(
        pathname.includes("/toy/") ? toy.tree : fixture.tree,
      );
    }
    if (pathname.includes("/git/blobs/")) {
      const content = fixture.content.get(pathname.split("/").at(-1)!);
      if (content === undefined) throw new Error("Unknown blob");
      return Response.json({
        encoding: "base64",
        content: Buffer.from(content).toString("base64"),
      });
    }
    if (pathname.endsWith("/languages"))
      return Response.json({ TypeScript: 1024, Dockerfile: 73 });
    if (pathname.endsWith("/commits")) {
      expect(searchParams.get("author")).toBe("Dev");
      expect(searchParams.get("sha")).toBe("main");
      expect(searchParams.get("per_page")).toBe("1");
      return Response.json([{ sha: sha(100), commit: { author: { date } } }], {
        headers: {
          link: '<https://api.github.com/repos/Dev/service/commits?page=8>; rel="last"',
        },
      });
    }
    if (pathname === "/graphql") {
      const payload = JSON.parse(String(init?.body));
      expect(payload.variables).toEqual({
        login: "Dev",
        from: "2026-08-30T00:00:00.000Z",
        to: date,
      });
      const rows = [
        {
          repository: {
            nameWithOwner: "Dev/service",
            visibility: "PUBLIC",
            isFork: false,
          },
          contributions: { totalCount: 5 },
        },
        {
          repository: {
            nameWithOwner: "Dev/private",
            visibility: "PRIVATE",
            isFork: false,
          },
          contributions: { totalCount: 90 },
        },
        {
          repository: {
            nameWithOwner: "Dev/fork",
            visibility: "PUBLIC",
            isFork: true,
          },
          contributions: { totalCount: 12 },
        },
        {
          repository: {
            nameWithOwner: "Dev/over-cap",
            visibility: "PUBLIC",
            isFork: false,
          },
          contributions: { totalCount: 1 },
        },
      ];
      return Response.json({
        data: {
          user: {
            login: "Dev",
            contributionsCollection: { commitContributionsByRepository: rows },
          },
        },
      });
    }
    throw new Error("Unexpected fixture URL");
  });
  return fetchHttp;
}

describe("GitHub collector", () => {
  it("builds contract-shaped evidence and restricts aggregation to eligible unique public repositories", async () => {
    const fetchHttp = collectorFixture();
    let id = 0;
    const collect = createGithubCollector({
      fetch: fetchHttp,
      serverToken: "server",
      maxRepositories: 3,
      now: () => new Date(date),
      createId: () => `fixture_${++id}`,
    });
    const { snapshot, repositories } = await collect({
      ...input,
      userToken: "oauth",
    });
    expect(PlatformSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(RepositoryEvidenceSchema.array().parse(repositories)).toEqual(
      repositories,
    );
    expect(
      repositories.map(({ repoFullName, isDuplicate }) => [
        repoFullName,
        isDuplicate,
      ]),
    ).toEqual([
      ["Dev/service", false],
      ["Dev/duplicate", true],
    ]);
    expect(repositories[0]).toMatchObject({
      commitCount: 8,
      lastPushedAt: date,
      repoUrl: "https://github.com/Dev/service",
    });
    expect(snapshot).toMatchObject({
      ...inputWithoutHandle(),
      platform: "github",
      collectionMethod: "auto_fetched",
      trustWeight: 1,
      fetchedAt: date,
      normalizedMetrics: {
        handle: "Dev",
        repositoryListingCapped: true,
        attemptedRepositoryCount: 3,
        analyzedRepositoryCount: 2,
        uniqueRepositoryCount: 1,
        commitCount: 8,
        languages: { TypeScript: 1024, Dockerfile: 73 },
        contributions: {
          repositories: [{ repoFullName: "Dev/service", commitCount: 5 }],
        },
      },
    });
    const urls = fetchHttp.mock.calls.map(([url]) => String(url)).join("\n");
    expect(urls).not.toMatch(/\/repos\/Dev\/(?:fork|private|empty|over-cap)\//);
    expect(JSON.stringify(snapshot)).not.toContain("Dev/private");
    expect(JSON.stringify({ snapshot, repositories })).not.toContain(
      "database.projects.filter",
    );
    for (const [, init] of fetchHttp.mock.calls) {
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer oauth",
      );
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("uses REST activity without credentials", async () => {
    const fetchHttp = collectorFixture();
    const collect = createGithubCollector({
      fetch: fetchHttp,
      serverToken: "",
      maxRepositories: 2,
    });
    const output = await collect(input);
    expect(output.snapshot.normalizedMetrics).toMatchObject({
      commitCount: 8,
      contributions: null,
    });
    expect(
      fetchHttp.mock.calls.some(([url]) => String(url).endsWith("/graphql")),
    ).toBe(false);
    expect(
      new Headers(fetchHttp.mock.calls[0][1]?.headers).has("authorization"),
    ).toBe(false);
  });

  it("returns a valid empty snapshot and rejects malformed upstream data", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(Response.json([]));
    const collect = createGithubCollector({
      fetch: fetchHttp,
      serverToken: "",
    });
    const output = await collect(input);
    expect(output.repositories).toEqual([]);
    expect(output.snapshot.normalizedMetrics).toMatchObject({
      commitCount: 0,
      languages: {},
    });
    fetchHttp.mockResolvedValueOnce(
      Response.json({ login: "Dev", public_repos: "broken" }),
    );
    await expect(collect(input)).rejects.toMatchObject({ name: "ZodError" });
  });

  it("bounds repository pagination even when every page contains excluded repos", async () => {
    const fetchHttp = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith("/users/dev")
        ? Response.json(profile)
        : Response.json([{ ...baseRepo, fork: true }], {
            headers: {
              link: '<https://api.github.com/users/Dev/repos?page=99>; rel="next"',
            },
          }),
    );
    const output = await createGithubCollector({
      fetch: fetchHttp,
      serverToken: "",
    })(input);
    expect(fetchHttp).toHaveBeenCalledTimes(4);
    expect(output.snapshot.normalizedMetrics).toMatchObject({
      repositoryListingCapped: true,
      attemptedRepositoryCount: 0,
    });
  });
});

function inputWithoutHandle() {
  return {
    candidateProfileId: input.candidateProfileId,
    collectionRunId: input.collectionRunId,
  };
}

describe("GitHub request retry policy", () => {
  it.each([401, 429])(
    "falls back from the OAuth token on HTTP %s",
    async (status) => {
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          Response.json({}, { status, headers: { "retry-after": "30" } }),
        )
        .mockResolvedValueOnce(Response.json({ ok: true }));
      const sleep = vi.fn(async () => {});
      const client = createGithubClient({
        userToken: "oauth",
        serverToken: "server",
        fetch: fetchHttp,
        sleep,
      });
      expect((await client.request("/users/dev")).data).toEqual({ ok: true });
      expect(
        fetchHttp.mock.calls.map(([, init]) =>
          new Headers(init?.headers).get("authorization"),
        ),
      ).toEqual(["Bearer oauth", "Bearer server"]);
      expect(sleep).not.toHaveBeenCalled();
    },
  );

  it.each([
    [403, { message: "You have exceeded a secondary rate limit" }, {}],
    [429, { message: "Too many requests" }, { "retry-after": "4" }],
    [
      403,
      {},
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1760000002" },
    ],
  ] as const)(
    "honors the rate response for HTTP %s (%j)",
    async (status, body, headers) => {
      let clock = 1_760_000_000_000;
      const sleep = vi.fn(async (delay: number) => {
        clock += delay;
      });
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json(body, { status, headers }))
        .mockResolvedValueOnce(Response.json({ ok: true }));
      const client = createGithubClient({
        serverToken: "server",
        fetch: fetchHttp,
        sleep,
        now: () => new Date(clock),
      });
      await expect(client.request("/users/dev")).resolves.toMatchObject({
        data: { ok: true },
      });
      const wait = headers["retry-after" as keyof typeof headers]
        ? 4_000
        : headers["x-ratelimit-reset" as keyof typeof headers]
          ? 3_000
          : 60_000;
      expect(sleep).toHaveBeenCalledExactlyOnceWith(wait);
    },
  );

  it("applies bounded backoff to a GraphQL rate error and returns the retry time", async () => {
    let clock = new Date(date).getTime();
    const sleep = vi.fn(async (delay: number) => {
      clock += delay;
    });
    const fetchHttp = vi.fn<typeof fetch>(async () =>
      Response.json({ errors: [{ type: "RATE_LIMITED" }] }),
    );
    const client = createGithubClient({
      serverToken: "server",
      fetch: fetchHttp,
      sleep,
      now: () => new Date(clock),
    });
    await expect(
      client.request("/graphql", { query: "{}" }),
    ).rejects.toMatchObject({
      status: 429,
      retryAt: new Date(new Date(date).getTime() + 180_000),
    });
    expect(sleep).toHaveBeenCalledExactlyOnceWith(60_000);
    expect(fetchHttp).toHaveBeenCalledTimes(2);
  });

  it("does not retry when Retry-After exceeds the wait budget", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({}, { status: 429, headers: { "retry-after": "120" } }),
      );
    const sleep = vi.fn(async () => {});
    const client = createGithubClient({
      serverToken: "server",
      fetch: fetchHttp,
      sleep,
    });
    await expect(client.request("/users/dev")).rejects.toBeInstanceOf(
      GithubRequestError,
    );
    expect(fetchHttp).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries network and server failures exponentially without retrying ordinary forbidden responses", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ message: "Forbidden" }, { status: 403 }),
      );
    const sleep = vi.fn(async () => {});
    const client = createGithubClient({
      serverToken: "",
      fetch: fetchHttp,
      sleep,
    });
    await expect(client.request("/users/dev")).rejects.toMatchObject({
      status: 403,
      retryAt: undefined,
    });
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
    expect(fetchHttp).toHaveBeenCalledTimes(3);
  });
});
