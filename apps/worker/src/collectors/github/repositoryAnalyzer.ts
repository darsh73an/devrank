import { RepositoryDetectedSignalsSchema } from "@devrank/contracts";
import { z } from "zod";

const treeObject = z.object({
  path: z.string().min(1),
  mode: z.string(),
  type: z.enum(["blob", "tree", "commit"]),
  size: z.number().int().nonnegative().optional(),
  sha: z.string().regex(/^[a-f0-9]{40}$/i),
});
export const githubTreeSchema = z.object({
  sha: z.string().regex(/^[a-f0-9]{40}$/i),
  truncated: z.boolean(),
  tree: z.array(treeObject),
});
type Tree = z.infer<typeof githubTreeSchema>;
type Entry = z.infer<typeof treeObject>;

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

const ignoredPath =
  /(?:^|\/)(?:node_modules|vendor|dist|build|coverage|\.next|\.venv|__pycache__|fixtures|snapshots)(?:\/|$)/i;
const sourceExtension =
  /\.(?:[cm]?[jt]sx?|vue|svelte|py|go|rs|java|kt|cs|rb|php|swift|cpp|tsx|scala|sql)$/i;
const testPath =
  /(?:^|\/)(?:tests?|__tests__|specs?|e2e|integration[-_]?tests)(?:\/|$)|\.(?:test|spec)\.[^.]+$|(?:^|\/)test_[^/]+\.py$|_test\.(?:go|py)$|(?:Test|Tests)\.java$/i;
const ciPath =
  /(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$|(?:^|\/)(?:\.gitlab-ci\.ya?ml|\.circleci\/config\.ya?ml|jenkinsfile|azure-pipelines\.ya?ml)$/i;
const dockerPath =
  /^(?:dockerfile(?:[.-].*)?|containerfile(?:[.-].*)?|(?:docker-)?compose(?:[.-][^.]+)?\.ya?ml)$/i;
const toolingPath =
  /^(?:\.eslintrc(?:\..+)?|eslint\.config\..+|tsconfig(?:\..+)?\.json|biome\.jsonc?|ruff\.toml|\.pylintrc|mypy\.ini|pyrightconfig\.json)$/i;
const manifestPath =
  /^(?:package\.json|pyproject\.toml|requirements\.txt|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|gemfile|cargo\.toml|composer\.json)$/i;
const readmePath = /^readme(?:\.[^.]+)?$/i;
const docPath =
  /(?:^|\/)(?:docs?|architecture|adr)(?:\/|$)|^(?:architecture|design|contributing|adr[-_].*)\.(?:md|rst|adoc)$/i;
const scaffoldName =
  /^(?:hello[-_ ]?world|(?:react|next|vue|angular|express|vite)[-_ ]?(?:starter|template)|(?:starter|demo|test|playground|sandbox))$/i;

const testBody =
  /\b(?:assert(?:[A-Z_][\w]*)?|expect|require\.\w+|t\.(?:Errorf?|Fatalf?|Fail)|Assert\.\w+)\s*\(|\bassert\s+\S/i;
const integrationPath =
  /(?:^|[\/._-])(?:integration|e2e|end[-_]?to[-_]?end)(?=[\/._-]|$)/i;

const frontend = {
  React: /\breact\b/i,
  "Next.js": /"next"\s*:|\bnextjs\b/i,
  Vue: /\bvue\b/i,
  Angular: /@angular\/core/i,
};
const backend = {
  Express: /\bexpress\b/i,
  NestJS: /@nestjs\/core/i,
  FastAPI: /\bfastapi\b/i,
  Django: /\bdjango\b/i,
  Spring: /spring-boot/i,
};
const databases = {
  PostgreSQL: /\b(?:postgresql|postgres|pg|psycopg)\b/i,
  MySQL: /\bmysql2?\b/i,
  SQLite: /\b(?:sqlite3?|better-sqlite3)\b/i,
  MongoDB: /\b(?:mongodb|mongoose)\b/i,
  Prisma: /\bprisma\b/i,
};

function detect(text: string, signatures: Record<string, RegExp>) {
  return Object.entries(signatures)
    .filter(([, expression]) => expression.test(text))
    .map(([name]) => name);
}

function relevantBlobs(tree: Tree) {
  return tree.tree
    .filter(
      (entry) =>
        entry.type === "blob" &&
        /^100(?:644|755)$/.test(entry.mode) &&
        (entry.size ?? 0) > 0 &&
        !ignoredPath.test(entry.path),
    )
    .sort(
      (a, b) =>
        a.path.split("/").length - b.path.split("/").length ||
        (a.path < b.path ? -1 : a.path === b.path ? 0 : 1),
    );
}

type ReadBlob = (sha: string) => Promise<string | null>;

async function sample(
  entries: Entry[],
  predicate: (path: string) => boolean,
  count: number,
  read: ReadBlob,
) {
  const result: { path: string; text: string }[] = [];
  for (const entry of entries
    .filter(({ path, size }) => size! <= 64 * 1024 && predicate(path))
    .slice(0, count)) {
    const raw = await read(entry.sha);
    if (!raw || raw.includes("\0")) continue;
    // Ignore standalone comment lines when looking for executable configuration or assertions.
    const text = raw
      .split(/\r?\n/)
      .filter((line) => !/^\s*(?:#|\/\/|\/\*|\*)/.test(line))
      .join("\n")
      .trim();
    if (text) result.push({ path: entry.path, text });
  }
  return result;
}

export async function analyzeRepository(
  repoName: string,
  tree: Tree,
  read: ReadBlob,
) {
  if (tree.truncated || scaffoldName.test(repoName)) return null;
  const entries = relevantBlobs(tree);
  const sources = entries.filter(
    ({ path, size }) =>
      size! >= 32 &&
      sourceExtension.test(path) &&
      !testPath.test(path) &&
      !/(?:^|\/)(?:\.github|docs?|examples?|scripts)(?:\/|$)|(?:config|min|generated)\.[^.]+$/i.test(
        path,
      ),
  );
  if (!sources.length) return null;
  const code = await sample(sources, () => true, 3, read);
  const meaningful = code.filter(
    ({ text }) =>
      text.length >= 80 &&
      text.split("\n").filter((line) => line.trim()).length >= 3 &&
      !/^\s*(?:print|console\.log|fmt\.Println)\s*\([^)]*hello[ ,_-]*world[^)]*\)\s*;?\s*$/i.test(
        text,
      ),
  );
  if (!meaningful.length) return null;

  const unitTests = (
    await sample(
      entries,
      (path) =>
        testPath.test(path) &&
        !integrationPath.test(path) &&
        sourceExtension.test(path),
      2,
      read,
    )
  ).filter(({ text }) => testBody.test(text));
  const integrationTests = (
    await sample(
      entries,
      (path) =>
        testPath.test(path) &&
        integrationPath.test(path) &&
        sourceExtension.test(path),
      2,
      read,
    )
  ).filter(({ text }) => testBody.test(text));
  const ci = (
    await sample(entries, (path) => ciPath.test(path), 2, read)
  ).filter(({ text }) =>
    /(?:^|\n)\s*(?:-\s*)?(?:run|uses|script):[ \t]*\S|\b(?:stage|sh)\s*\(/i.test(
      text,
    ),
  );
  const docker = (
    await sample(entries, (path) => dockerPath.test(basename(path)), 2, read)
  ).filter(
    ({ text }) =>
      (/^\s*FROM\s+\S+/im.test(text) &&
        /^\s*(?:RUN|COPY|ADD|CMD|ENTRYPOINT)\s+\S+/im.test(text)) ||
      (/^\s*services\s*:/im.test(text) &&
        /^\s+(?:image|build)\s*:\s*\S+/im.test(text)),
  );
  const tooling = await sample(
    entries,
    (path) => toolingPath.test(basename(path)),
    2,
    read,
  );
  const manifests = await sample(
    entries,
    (path) => manifestPath.test(basename(path)),
    2,
    read,
  );
  const configuration = manifests.map(({ text }) => text).join("\n");
  const commands = [configuration, ...ci.map(({ text }) => text)].join("\n");
  const hasLinting =
    tooling.some(
      ({ path, text }) =>
        /eslint|biome|ruff|pylint/i.test(path) && /[\w@]{3}/.test(text),
    ) ||
    /\b(?:eslint|biome\s+(?:ci|check|lint)|ruff\s+check|pylint|npm\s+run\s+lint)\b/i.test(
      commands,
    );
  const hasTypeChecking =
    tooling.some(
      ({ path, text }) =>
        /(?:tsconfig|mypy|pyright)/i.test(path) &&
        /compilerOptions|extends|mypy|typeCheckingMode/i.test(text),
    ) || /\b(?:tsc|mypy|pyright|npm\s+run\s+typecheck)\b/i.test(commands);
  const hasReadme = entries.some(
    ({ path, size }) => readmePath.test(basename(path)) && size! >= 24,
  );
  const hasArchitectureDocs = entries.some(
    ({ path, size }) =>
      docPath.test(path) && /\.(?:md|rst|adoc)$/i.test(path) && size! >= 64,
  );
  const isMonorepo =
    /"workspaces"\s*:/i.test(configuration) ||
    entries.some(({ path }) =>
      /^(?:pnpm-workspace\.yaml|lerna\.json|nx\.json|turbo\.json)$/i.test(path),
    );
  const databaseNames = new Set(
    detect(
      configuration + "\n" + docker.map(({ text }) => text).join("\n"),
      databases,
    ),
  );
  if (entries.some(({ path }) => /(?:^|\/)schema\.prisma$/i.test(path)))
    databaseNames.add("Prisma");
  const hasDatabaseEvidence =
    databaseNames.size > 0 ||
    entries.some(({ path }) => /(?:^|\/)migrations\/.*\.sql$/i.test(path));
  const hasApiRoutes =
    meaningful.some(({ text }) =>
      /\b(?:app|router)\.(?:get|post|put|delete|patch)\(|@(?:GetMapping|PostMapping|app\.get)\b/i.test(
        text,
      ),
    ) ||
    sources.some(({ path }) =>
      /(?:^|\/)(?:app|pages)\/api\/.*\.(?:ts|js)$/i.test(path),
    );
  const engineering = {
    unit_tests: unitTests.length > 0,
    integration_tests: integrationTests.length > 0,
    ci_cd: ci.length > 0,
    containers: docker.length > 0,
    linting: hasLinting,
    type_checking: hasTypeChecking,
    readme: hasReadme,
    architecture_docs: hasArchitectureDocs,
  };
  const signals = Object.entries(engineering)
    .filter(([, found]) => found)
    .map(([name]) => name);
  return {
    detectedSignals: RepositoryDetectedSignalsSchema.parse({
      frontendFrameworks: detect(configuration, frontend),
      backendFrameworks: detect(configuration, backend),
      databases: [...databaseNames].sort(),
      hasApiRoutes,
      hasDatabaseEvidence,
      hasTests: engineering.unit_tests || engineering.integration_tests,
      hasCi: engineering.ci_cd,
      hasDocker: engineering.containers,
      hasReadme,
      isMonorepo,
      signals,
      hasUnitTests: engineering.unit_tests,
      hasIntegrationTests: engineering.integration_tests,
      hasLinting,
      hasTypeChecking,
      hasArchitectureDocs,
      evidencePaths: [...unitTests, ...integrationTests, ...ci, ...docker].map(
        ({ path }) => path,
      ),
    }),
    qualityScore: Math.min(
      100,
      20 + Math.min(sources.length, 8) * 2 + signals.length * 8,
    ),
  };
}
