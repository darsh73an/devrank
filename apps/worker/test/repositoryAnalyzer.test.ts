import { createHash } from "node:crypto";
import { RepositoryDetectedSignalsSchema } from "@devrank/contracts";
import { describe, expect, it, vi } from "vitest";
import { GithubRequestError } from "../src/collectors/github/client";
import {
  analyzeRepository,
  githubTreeSchema,
} from "../src/collectors/github/repositoryAnalyzer";

const sha = (n: number) => n.toString(16).padStart(40, "0");
const source = {
  repoUrl: "https://github.com/Dev/project",
  defaultBranch: "main",
  commitSha: sha(100),
  treeSha: sha(101),
};

async function scan(
  contents: Record<string, string>,
  options: {
    truncated?: boolean;
    reverse?: boolean;
    inaccessible?: string;
  } = {},
) {
  const tree = githubTreeSchema.parse({
    sha: source.treeSha,
    truncated: options.truncated ?? false,
    tree: Object.entries(contents).map(([path, text]) => ({
      path,
      sha: createHash("sha1")
        .update(`blob ${Buffer.byteLength(text)}\0`)
        .update(text)
        .digest("hex"),
      mode: "100644",
      type: "blob",
      size: Buffer.byteLength(text),
    })),
  });
  if (options.reverse) tree.tree.reverse();
  const read = vi.fn(async ({ path }: { path: string }) => {
    if (path === options.inaccessible) throw new GithubRequestError(404);
    return contents[path];
  });
  const result = await analyzeRepository(tree, read, source);
  expect(RepositoryDetectedSignalsSchema.parse(result.detectedSignals)).toEqual(
    result.detectedSignals,
  );
  return { ...result, read };
}

describe("repository signal analysis", () => {
  it("finds frontend frameworks and a Next.js route without running package scripts", async () => {
    const { detectedSignals } = await scan({
      "package.json": JSON.stringify({
        dependencies: { react: "1", next: "1", vue: "1", "@angular/core": "1" },
        scripts: { postinstall: "fixture-command-that-must-never-run" },
      }),
      "app/api/route.ts":
        "export async function GET() { return Response.json({}); }",
      "README.md": "# Web\n## Architecture\nThis project renders project data.",
    });
    expect(detectedSignals).toMatchObject({
      frontendFrameworks: ["Angular", "Next.js", "React", "Vue"],
      backendFrameworks: [],
      hasApiRoutes: true,
      hasReadme: true,
      hasArchitectureDocs: true,
      isMonorepo: false,
    });
    expect(JSON.stringify(detectedSignals)).not.toContain("fixture-command");
  });

  it("finds backend frameworks, API routes, database schemas and migrations across package roots", async () => {
    const { detectedSignals } = await scan({
      "package.json": JSON.stringify({ workspaces: ["apps/*"] }),
      "apps/gateway/package.json": JSON.stringify({
        dependencies: { express: "1", "@nestjs/core": "1" },
      }),
      "apps/python/requirements.txt": "fastapi>=0.2\npsycopg[binary]==3.0",
      "apps/django/pyproject.toml":
        '[tool.poetry.dependencies]\nDjango = "^5"\n[tool.ruff]\nline-length=100',
      "apps/jvm/pom.xml":
        "<project><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency></dependencies></project>",
      "apps/python/routes/projects.py":
        '@router.get("/projects")\ndef projects():\n    return []',
      "apps/django/urls.py":
        "urlpatterns = [path('projects/', views.projects)]",
      "apps/jvm/src/main/java/Projects.java":
        '@GetMapping("/projects") List<Project> all() { return projects; }',
      "apps/gateway/prisma/schema.prisma":
        'datasource db { provider = "postgresql" }\nmodel Project { id String @id }',
      "apps/gateway/prisma/migrations/v1/migration.sql":
        "CREATE TABLE project (id text PRIMARY KEY);",
      "apps/django/projects/migrations/0001_initial.py":
        "class Migration(migrations.Migration):\n    operations = [migrations.CreateModel(name='Project')]",
    });
    expect(detectedSignals).toMatchObject({
      frontendFrameworks: [],
      backendFrameworks: ["Django", "Express", "FastAPI", "NestJS", "Spring"],
      databases: ["PostgreSQL", "Prisma"],
      hasApiRoutes: true,
      hasDatabaseEvidence: true,
      hasDatabaseSchema: true,
      hasMigrations: true,
      isMonorepo: true,
    });
    expect(detectedSignals.provenance).toMatchObject({
      files: expect.arrayContaining([
        expect.objectContaining({
          signal: "api_routes",
          path: "apps/django/urls.py",
          blobSha: expect.stringMatching(/^[a-f0-9]{40}$/),
          basis: "file_contents",
          url: `${source.repoUrl}/blob/${source.commitSha}/apps/django/urls.py`,
        }),
        expect.objectContaining({
          signal: "database_migrations",
          path: "apps/django/projects/migrations/0001_initial.py",
        }),
      ]),
    });
  });

  it("combines full-stack and workspace evidence with stable, commit-pinned citations", async () => {
    const files = {
      "pnpm-workspace.yaml": "packages:\n  - 'apps/*'",
      "apps/web/package.json": '{"dependencies":{"vue":"^3"}}',
      "apps/server/package.json": '{"dependencies":{"express":"^5"}}',
      "apps/server/src/routes/project routes.ts":
        'router.get("/projects", handler);',
      "apps/server/src/services/projects.ts": "export const projects = [];",
      "apps/server/db/schema.sql":
        "CREATE TABLE project (id integer PRIMARY KEY);",
      "apps/web/docs/architecture.md":
        "# Architecture\nWeb and API are separate workspaces.",
    };
    const { read, ...normal } = await scan(files);
    const { read: reversedRead, ...reversed } = await scan(files, {
      reverse: true,
    });
    expect(reversed).toEqual(normal);
    expect(reversedRead.mock.calls).toEqual(read.mock.calls);
    expect(normal.detectedSignals).toMatchObject({
      frontendFrameworks: ["Vue"],
      backendFrameworks: ["Express"],
      hasApiRoutes: true,
      hasDatabaseSchema: true,
      hasArchitectureLayout: true,
      hasArchitectureDocs: true,
      isMonorepo: true,
    });
    expect(normal.detectedSignals.provenance).toMatchObject({
      source: "github_rest",
      commitSha: source.commitSha,
      treeSha: source.treeSha,
      files: expect.arrayContaining([
        expect.objectContaining({
          signal: "api_routes",
          url: `${source.repoUrl}/blob/${source.commitSha}/apps/server/src/routes/project%20routes.ts`,
        }),
      ]),
    });
  });

  it("weights SDE engineering evidence and distinguishes unit tests, integration tests, Docker and Compose", async () => {
    const { detectedSignals, qualityScore } = await scan({
      "src/search.go": "package search\nfunc Find() int { return 1 }",
      "src/search_test.go":
        'func TestFind(t *testing.T) { if Find() != 1 { t.Fatal("broken") } }',
      "tests/integration/search_test.py":
        "def test_search():\n    assert request('/search').status == 200",
      ".github/workflows/ci.yml":
        "jobs:\n  test:\n    steps:\n      - run: npm run lint && npm run typecheck",
      Dockerfile: "FROM golang:1\nCOPY . /app\nRUN go build",
      "deploy/compose.yaml":
        "services:\n  db:\n    image: postgres:16\n  api:\n    build: .",
      "README.md":
        "# Service\n## Architecture\nThe service indexes project names.",
    });
    expect(qualityScore).toBe(70);
    expect(detectedSignals).toMatchObject({
      hasTests: true,
      hasUnitTests: true,
      hasIntegrationTests: true,
      hasCi: true,
      hasDocker: true,
      hasDockerfile: true,
      hasCompose: true,
      hasLinting: true,
      hasTypeChecking: true,
      hasReadme: true,
      hasArchitectureDocs: true,
      databases: ["PostgreSQL"],
      scanStatus: "complete",
      qualityScoreIsLowerBound: false,
    });
  });

  it("recognizes separate project roots without a workspace manifest", async () => {
    const { detectedSignals } = await scan({
      "frontend/package.json": '{"dependencies":{"react":"^19"}}',
      "backend/requirements.txt": "fastapi>=0.2",
    });
    expect(detectedSignals).toMatchObject({ isMonorepo: true });
    expect(detectedSignals.provenance).toMatchObject({
      files: expect.arrayContaining([
        expect.objectContaining({
          signal: "monorepo",
          path: "frontend/package.json",
          basis: "tree_path",
        }),
        expect.objectContaining({
          signal: "monorepo",
          path: "backend/requirements.txt",
          basis: "tree_path",
        }),
      ]),
    });
  });

  it("leaves comments, non-dependency framework names and placeholder config without signals", async () => {
    const { detectedSignals, qualityScore } = await scan({
      "package.json": '{"name":"react","description":"Express and Spring"}',
      "src/main.js": 'console.log("Hello world");',
      "test/fake.test.ts":
        "// expect(false).toBe(true);\n/* expect(false).toBe(true); */",
      ".github/workflows/ci.yml": "name: CI\njobs:\n  test:\n    steps:",
      Dockerfile: "# FROM node:22\n# RUN npm test",
      "vendor/project.test.ts": "it('passes', () => expect(true).toBe(true));",
    });
    expect(detectedSignals).toMatchObject({
      frontendFrameworks: [],
      backendFrameworks: [],
      hasTests: false,
      hasCi: false,
      hasDocker: false,
      scanStatus: "complete",
      signalAvailability: {
        frontend_framework: "missing",
        unit_tests: "missing",
        ci_cd: "missing",
      },
    });
    expect(qualityScore).toBe(0);
  });

  it("reports missing signals for a known empty inventory", async () => {
    const { detectedSignals, qualityScore, read } = await scan({});
    expect(detectedSignals).toMatchObject({
      scanStatus: "empty",
      signalAvailability: {
        frontend_framework: "missing",
        unit_tests: "missing",
      },
      provenance: { files: [] },
    });
    expect(qualityScore).toBe(0);
    expect(read).not.toHaveBeenCalled();
  });

  it("preserves observed evidence in a truncated tree and marks unobserved signals unavailable", async () => {
    const { detectedSignals, qualityScore } = await scan(
      {
        "package.json": '{"dependencies":{"react":"1"}}',
      },
      { truncated: true },
    );
    expect(qualityScore).toBe(4);
    expect(detectedSignals).toMatchObject({
      frontendFrameworks: ["React"],
      scanStatus: "partial",
      signalAvailability: {
        frontend_framework: "present",
        backend_framework: "unavailable",
      },
      qualityScoreIsLowerBound: true,
      issues: [{ stage: "tree", reason: "truncated_tree" }],
    });
  });

  it("keeps valid files when a manifest is malformed, a unit test is inaccessible and a Dockerfile exceeds the text bound", async () => {
    const { detectedSignals, read } = await scan(
      {
        "package.json": '{"dependencies":',
        "tests/unit/search.test.ts": "expect(search()).toEqual([]);",
        Dockerfile: "x".repeat(65_537),
        "README.md": "# Search service\nIndexes local project names.",
      },
      { inaccessible: "tests/unit/search.test.ts" },
    );
    expect(detectedSignals).toMatchObject({
      hasReadme: true,
      qualityScoreIsLowerBound: true,
      signalAvailability: {
        frontend_framework: "unavailable",
        unit_tests: "unavailable",
        integration_tests: "missing",
        dockerfile: "unavailable",
        readme: "present",
      },
      issues: expect.arrayContaining([
        expect.objectContaining({
          stage: "blob",
          path: "package.json",
          reason: "invalid_response",
        }),
        expect.objectContaining({
          stage: "blob",
          path: "tests/unit/search.test.ts",
          httpStatus: 404,
        }),
        expect.objectContaining({
          stage: "blob",
          path: "Dockerfile",
          reason: "file_too_large",
        }),
      ]),
    });
    expect(read.mock.calls.map(([file]) => file.path)).not.toContain(
      "Dockerfile",
    );
  });

  it("marks unsampled file groups incomplete", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 13 }, (_, index) => [
        `tests/unit/test-${index}.test.ts`,
        `export const fixture = ${index};`,
      ]),
    );
    const { detectedSignals, read } = await scan(files);
    expect(read).toHaveBeenCalledTimes(12);
    expect(detectedSignals).toMatchObject({
      scanStatus: "partial",
      signalAvailability: {
        unit_tests: "unavailable",
        integration_tests: "missing",
      },
      issues: [
        {
          stage: "blob",
          reason: "file_limit",
          skippedFiles: 1,
          affectedSignals: ["unit_tests"],
        },
      ],
    });
  });

  it("rejects no-op assertions, steps, empty config and example text as engineering evidence", async () => {
    const { detectedSignals, qualityScore, qualityExclusion } = await scan({
      "src/utility.ts":
        "export const slug = (name: string) => name.trim().toLowerCase();",
      "src/routes/todo.ts": "// TODO",
      "src/services/todo.ts": "/* placeholder */",
      "test/utility.test.ts": `test('placeholder', () => expect(1 + 1).toBe(2));
        test.skip('disabled', () => expect(slug('Name')).toEqual('name'));
        const example = 'expect(slug()).toBeDefined()';`,
      "test/integration/utility_test.py":
        "def test_placeholder():\n    assert True",
      ".github/workflows/ci.yml":
        "jobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n        if: false\n      - run: |\n          echo 'npm test && npm run lint'\n          true",
      "package.json":
        '{"scripts":{"lint":"echo eslint","typecheck":"printf tsc"}}',
      Dockerfile:
        'FROM node:22\nRUN echo "npm run build"\nCMD ["echo", "start"]',
      "compose.yaml":
        "services:\n  api:\n    image: null\n    build: {}\nother:\n  image: postgres:16",
      "eslint.config.js": "export default [];",
      "tsconfig.json": '{"compilerOptions":{}}',
      "prisma/schema.prisma": 'datasource db { provider = "postgresql" }',
      "prisma/migrations/0001/migration.sql": "SELECT 'CREATE TABLE example';",
      "docs/architecture.md": "# Architecture\nTODO",
      "README.md": "# Example\n<!-- Add your content here -->",
      "apps/api/package.json": "{}",
      "apps/web/package.json": "{}",
      "pnpm-workspace.yaml": "packages: []",
    });
    expect(qualityExclusion).toBeNull();
    expect(qualityScore).toBe(0);
    expect(detectedSignals).toMatchObject({
      hasTests: false,
      hasCi: false,
      hasDocker: false,
      hasDatabaseEvidence: false,
      hasLinting: false,
      hasTypeChecking: false,
      hasReadme: false,
      hasArchitectureDocs: false,
      hasArchitectureLayout: false,
      isMonorepo: false,
      rejectedFiles: expect.arrayContaining([
        expect.objectContaining({
          path: "test/utility.test.ts",
          reason: "unsupported_signal",
        }),
        expect.objectContaining({
          path: "Dockerfile",
          reason: "unsupported_signal",
        }),
        expect.objectContaining({
          path: "src/routes/todo.ts",
          reason: "placeholder_content",
        }),
      ]),
    });
  });

  it("keeps actual commands, short documentation and runnable assertions", async () => {
    const { detectedSignals } = await scan({
      "test/ProjectTest.java":
        "@Test void count() { assertEquals(1, project.count()); }",
      ".github/workflows/ci.yml":
        "jobs:\n  test:\n    steps:\n      - run: |\n          npm test\n          echo 'done'\n          npm run lint",
      "compose.yaml": "services:\n  api:\n    build: .",
      "README.md": "# Tiny tool\nConverts CSV to JSON.",
    });
    expect(detectedSignals).toMatchObject({
      hasUnitTests: true,
      hasCi: true,
      hasLinting: true,
      hasCompose: true,
      hasReadme: true,
    });
  });

  it("deduplicates identical file evidence and keeps the same canonical citation after reordering", async () => {
    const body = "expect(readProject()).toBeDefined();";
    const files = { "tests/b.test.ts": body, "tests/a.test.ts": body };
    const first = await scan(files);
    const second = await scan(files, { reverse: true });
    expect(first.detectedSignals.provenance).toEqual(
      second.detectedSignals.provenance,
    );
    expect(first.detectedSignals.provenance).toMatchObject({
      files: [
        {
          signal: "unit_tests",
          path: "tests/a.test.ts",
          evidenceKey: expect.any(String),
        },
      ],
    });
    expect(first.read).toHaveBeenCalledTimes(1);
  });

  it("keeps an apparent starter when its tree was truncated", async () => {
    const { qualityExclusion, detectedSignals } = await scan(
      { "src/main.js": 'console.log("Hello, World!");' },
      { truncated: true },
    );
    expect(qualityExclusion).toBeNull();
    expect(detectedSignals).toMatchObject({ scanStatus: "partial" });
  });
});
