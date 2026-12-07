import { z } from "zod";
import {
  hasDocumentation,
  hasTestAssertion,
  meaningfulCommands,
} from "./repositoryQuality";

export const signalWeights = {
  frontend_framework: 4,
  backend_framework: 4,
  api_routes: 6,
  database_dependency: 0,
  database_schema: 8,
  database_migrations: 6,
  unit_tests: 12,
  integration_tests: 14,
  ci_cd: 12,
  dockerfile: 8,
  compose: 6,
  linting: 5,
  type_checking: 5,
  readme: 4,
  architecture_docs: 4,
  architecture_layout: 2,
  monorepo: 0,
};

export type Signal = keyof typeof signalWeights;
export type Finding = { signal: Signal; value?: string };

const textSource = /\.(?:[cm]?[jt]sx?|py|java|kt|go|rs|rb|cs|vue)$/i;
const testPath =
  /(?:^|\/)(?:tests?|__tests__|specs?|e2e|integration[-_]?tests)(?:\/|$)|\.(?:test|spec)\.[^.]+$|(?:^|\/)test_[^/]+\.py$|_test\.(?:go|py)$|(?:Test|Tests)\.java$/i;
const integrationPath =
  /(?:^|[\/._-])(?:integration(?:tests?)?|e2e|end[-_]?to[-_]?end)(?=[\/._-]|$)|(?:IT|IntegrationTest)\.java$/i;

export function sourceFileKind(path: string) {
  if (textSource.test(path)) return testPath.test(path) ? "test" : "source";
}
const ciPath =
  /(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$|(?:^|\/)(?:\.gitlab-ci\.ya?ml|\.circleci\/config\.ya?ml|jenkinsfile|azure-pipelines\.ya?ml)$/i;
const lintCommand =
  /^(?:(?:npx|bunx|pnpm\s+exec|yarn\s+exec|uv\s+run)\s+)?(?:eslint|biome\s+(?:ci|check|lint)|ruff\s+check|pylint|(?:npm\s+run|pnpm(?:\s+run)?|yarn(?:\s+run)?)\s+lint)\b/i;
const typeCommand =
  /^(?:(?:npx|bunx|pnpm\s+exec|yarn\s+exec|uv\s+run)\s+)?(?:tsc|mypy|pyright|(?:npm\s+run|pnpm(?:\s+run)?|yarn(?:\s+run)?)\s+typecheck)\b/i;
const lintConfig =
  /^(?:\.eslintrc(?:\..+)?|eslint\.config\..+|biome\.jsonc?|\.?ruff\.toml|\.pylintrc)$/i;
const typeConfig =
  /^(?:tsconfig(?:\..+)?\.json|mypy\.ini|pyrightconfig\.json)$/i;
const packageManifest =
  /^(?:package\.json|pyproject\.toml|requirements(?:[-.][\w.-]+)?\.txt|pom\.xml|build\.gradle(?:\.kts)?)$/i;
const readmePath = /^readme(?:\.[^.]+)?$/i;
const docs = /\.(?:md|rst|adoc)$/i;
const dbSchema =
  /\.prisma$|(?:^|\/)(?:schema|ddl)\.sql$|(?:^|\/)(?:db|database|schema|ddl)\/.*\.sql$/i;
const dbMigration =
  /(?:^|\/)(?:migrations?|(?:alembic|flyway)\/versions)\/.*\.(?:sql|py|[jt]s|xml|ya?ml)$/i;

const frontend = new Map([
  ["react", "React"],
  ["next", "Next.js"],
  ["vue", "Vue"],
  ["@angular/core", "Angular"],
]);
const backend = new Map([
  ["express", "Express"],
  ["@nestjs/core", "NestJS"],
  ["fastapi", "FastAPI"],
  ["django", "Django"],
]);
const databases = new Map([
  ["pg", "PostgreSQL"],
  ["psycopg", "PostgreSQL"],
  ["psycopg2", "PostgreSQL"],
  ["postgres", "PostgreSQL"],
  ["mysql", "MySQL"],
  ["mysql2", "MySQL"],
  ["sqlite3", "SQLite"],
  ["better-sqlite3", "SQLite"],
  ["mongodb", "MongoDB"],
  ["mongoose", "MongoDB"],
  ["pymongo", "MongoDB"],
  ["prisma", "Prisma"],
  ["@prisma/client", "Prisma"],
]);

const packageSchema = z.object({
  name: z.string().min(1).optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  workspaces: z
    .union([z.array(z.string()), z.object({ packages: z.array(z.string()) })])
    .optional(),
});

export class InvalidManifestError extends Error {}

function parsePackage(text: string) {
  try {
    return packageSchema.parse(JSON.parse(text.replace(/^\uFEFF/, "")));
  } catch {
    throw new InvalidManifestError();
  }
}

export function hasProjectManifest(path: string, text: string) {
  if (/(?:^|\/)package\.json$/i.test(path)) {
    try {
      const { name, dependencies, devDependencies, peerDependencies, scripts } =
        parsePackage(text);
      return Boolean(
        name ||
        [dependencies, devDependencies, peerDependencies, scripts].some(
          (entries) => entries && Object.keys(entries).length,
        ),
      );
    } catch {
      return false;
    }
  }
  if (/\.toml$/i.test(path))
    return /^\s*\[(?:project|tool\.poetry(?:\.dependencies)?)\][ \t]*\r?\n\s*[\w.-]+\s*=/m.test(
      text,
    );
  if (/\.txt$/i.test(path))
    return /^\s*[\w.-]+(?:\[|\s*(?:[<=>!~@]|$))/m.test(text);
  if (/\.xml$/i.test(path)) return /<artifactId>\s*[^\s<]/i.test(text);
  return /\b(?:plugins|dependencies)\s*\{\s*\w+/i.test(text);
}

function addCommands(findings: Finding[], commands: string[]) {
  if (commands.some((command) => lintCommand.test(command)))
    findings.push({ signal: "linting" });
  if (commands.some((command) => typeCommand.test(command)))
    findings.push({ signal: "type_checking" });
}

function dependencyFindings(names: string[]) {
  const findings: Finding[] = [];
  for (const name of names) {
    const clientFramework = frontend.get(name);
    const serverFramework = backend.get(name);
    const database = databases.get(name);
    if (clientFramework)
      findings.push({ signal: "frontend_framework", value: clientFramework });
    if (serverFramework)
      findings.push({ signal: "backend_framework", value: serverFramework });
    if (database)
      findings.push({ signal: "database_dependency", value: database });
  }
  return findings;
}

function inspectManifest(path: string, text: string): Finding[] {
  if (/\bpackage\.json$/i.test(path)) {
    const manifest = parsePackage(text);
    const findings = dependencyFindings([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
    ]);
    const workspaces = manifest.workspaces;
    if (
      (Array.isArray(workspaces) ? workspaces : workspaces?.packages)?.some(
        (workspace) => workspace.trim(),
      )
    )
      findings.push({ signal: "monorepo" });
    addCommands(
      findings,
      Object.values(manifest.scripts ?? {}).flatMap(meaningfulCommands),
    );
    return findings;
  }
  if (/(?:^|\/)(?:pom\.xml|build\.gradle(?:\.kts)?)$/i.test(path)) {
    const spring =
      /<groupId>\s*org\.springframework(?:\.boot)?\s*<\/groupId>|["']org\.springframework(?:\.boot)?:spring-[\w-]+/i;
    return spring.test(text)
      ? [{ signal: "backend_framework", value: "Spring" }]
      : [];
  }

  const requirements = /(?:^|\/)requirements/i.test(path)
    ? text
    : [
        ...[...text.matchAll(/^\s*dependencies\s*=\s*\[([^\]]*)\]/gm)].flatMap(
          ([, list]) =>
            [...list.matchAll(/["']([\w.-]+)[^"']*["']/g)].map(
              ([, name]) => name,
            ),
        ),
        ...[
          ...text.matchAll(
            /^\s*\[tool\.poetry\.dependencies\][ \t]*\r?\n((?:[ \t]*(?!\[)[^\n]*\n?|\n)*)/gm,
          ),
        ].flatMap(([, table]) =>
          [...table.matchAll(/^\s*([\w.-]+)\s*=/gm)].map(([, name]) => name),
        ),
      ].join("\n");
  const names = [...requirements.matchAll(/^\s*([\w.-]+)/gm)].map(([, name]) =>
    name.toLowerCase(),
  );
  const findings = dependencyFindings(names);
  if (/^\s*\[tool\.(?:ruff|pylint)(?:\.[\w.-]+)?\]/m.test(text))
    findings.push({ signal: "linting" });
  if (/^\s*\[tool\.(?:mypy|pyright)\]/m.test(text))
    findings.push({ signal: "type_checking" });
  return findings;
}

function inspectRoutes(path: string, text: string): Finding[] {
  const express =
    /\b(?:app|router|server)\s*\.\s*(?:get|post|put|patch|delete|head|options|all)\s*\(\s*['"`]\//i;
  const decorators =
    /@(?:Get|Post|Put|Patch|Delete|Head|Options|All|RequestMapping|GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping)\s*\(/;
  const fastApi =
    /@\w+\.(?:get|post|put|patch|delete|head|options|api_route)\s*\(\s*['"]\//;
  const django = /\burlpatterns\b[\s\S]*?\b(?:path|re_path)\s*\(/;
  const appRouter =
    /(?:^|\/)app\/api\/(?:[^/]+\/)*route\.[cm]?[jt]sx?$/i.test(path) &&
    /\bexport\s+(?:(?:async\s+)?function\s+|const\s+|\{[^}]*\b)(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/.test(
      text,
    );
  const pagesRouter =
    /(?:^|\/)pages\/api\/.+\.[cm]?[jt]sx?$/i.test(path) &&
    /\bexport\s+default\b/.test(text);
  return express.test(text) ||
    decorators.test(text) ||
    fastApi.test(text) ||
    django.test(text) ||
    appRouter ||
    pagesRouter
    ? [{ signal: "api_routes" }]
    : [];
}

function inspectDatabase(path: string, text: string): Finding[] {
  const provider =
    /\bprovider\s*=\s*["'](postgresql|mysql|sqlite|mongodb|sqlserver|cockroachdb)["']/i.exec(
      text,
    );
  const databaseNames: Record<string, string> = {
    postgresql: "PostgreSQL",
    mysql: "MySQL",
    sqlite: "SQLite",
    mongodb: "MongoDB",
    sqlserver: "SQL Server",
    cockroachdb: "CockroachDB",
  };
  if (/\.prisma$/i.test(path)) {
    if (!/\b(?:model|type)\s+\w+\s*\{\s*\w+\s+\w+/i.test(text)) return [];
    return [
      { signal: "database_schema", value: "Prisma" },
      ...(provider
        ? [
            {
              signal: "database_schema" as const,
              value: databaseNames[provider[1].toLowerCase()],
            },
          ]
        : []),
    ];
  }
  const sql =
    /(?:^|[;\n])\s*(?:create|alter|drop)\s+(?:table|index|schema|view|type|sequence|extension)\b/i;
  if (dbMigration.test(path)) {
    const migration =
      sql.test(text) ||
      /\bmigrations\.(?:CreateModel|AddField|RemoveField|AlterField|RunSQL|RenameModel)\s*\(|\bop\.(?:create_table|add_column|execute)\s*\(|\b(?:queryRunner\.query|createTable)\s*\(/i.test(
        text,
      );
    return migration ? [{ signal: "database_migrations" }] : [];
  }
  return sql.test(text) ? [{ signal: "database_schema" }] : [];
}

type FileRule = {
  signals: readonly Signal[];
  limit: number;
  matches(path: string, name: string): boolean;
  inspect(path: string, text: string): Finding[];
};

function enabledWorkflow(text: string) {
  const lines = text.split(/\r?\n/);
  const disabled = new Set<number>();
  for (const [index, line] of lines.entries()) {
    if (disabled.has(index)) continue;
    const condition =
      /^([ \t]*)(-\s+)?if:[ \t]*(?:false|\$\{\{\s*false\s*\}\})[ \t]*(?:#.*)?$/i.exec(
        line,
      );
    if (!condition) continue;
    const [, indent, listPrefix] = condition;
    let start = index;
    if (!listPrefix) {
      while (start > 0) {
        start--;
        const level = lines[start].search(/\S/);
        if (level >= 0 && level < indent.length) break;
      }
    }
    const parentLevel = lines[start].search(/\S/);
    disabled.add(start);
    for (let next = start + 1; next < lines.length; next++) {
      const level = lines[next].search(/\S/);
      if (level >= 0 && level <= parentLevel) break;
      disabled.add(next);
    }
  }
  return lines.filter((_line, index) => !disabled.has(index)).join("\n");
}

function workflowCommands(text: string) {
  const lines = text.split(/\r?\n/);
  const commands: string[] = [];
  for (const [index, line] of lines.entries()) {
    const key = /^([ \t]*)(-\s+)?(?:run|script):[ \t]*(.*)$/i.exec(line);
    if (!key) continue;
    const [, indent, listPrefix, value] = key;
    if (value && !/^[|>][+-]?(?:\s|$)/.test(value)) {
      commands.push(value);
      continue;
    }
    const level = indent.length + (listPrefix?.length ?? 0);
    for (let next = index + 1; next < lines.length; next++) {
      const line = lines[next];
      if (!line.trim()) continue;
      if (line.search(/\S/) <= level) break;
      commands.push(line.trim().replace(/^-\s+/, ""));
    }
  }
  for (const [, command] of text.matchAll(/\bsh\s*\(\s*['"]([^'"\n]+)['"]/g))
    commands.push(command);
  return commands.flatMap(meaningfulCommands);
}

function dockerSteps(text: string) {
  for (const [, instruction, value] of text.matchAll(
    /^\s*(RUN|COPY|ADD|CMD|ENTRYPOINT)[ \t]+(.+)$/gim,
  )) {
    if (/^(?:COPY|ADD)$/i.test(instruction) && value.trim().includes(" "))
      return true;
    if (/^(?:COPY|ADD)$/i.test(instruction)) continue;
    if (!value.startsWith("[")) {
      if (meaningfulCommands(value).length) return true;
      continue;
    }
    try {
      const argv = z.array(z.string()).safeParse(JSON.parse(value));
      if (
        argv.success &&
        argv.data.length &&
        meaningfulCommands(argv.data[0]).length
      )
        return true;
    } catch {
      // An invalid exec-form instruction cannot substantiate container work.
    }
  }
  return false;
}

function composeServices(text: string) {
  const lines = text.split(/\r?\n/);
  const services = lines.findIndex((line) => /^services:[ \t]*$/.test(line));
  if (services < 0) return "";
  const end = lines.findIndex(
    (line, index) => index > services && /^\S/.test(line),
  );
  return lines.slice(services + 1, end < 0 ? undefined : end).join("\n");
}

export function isImplementationSource(path: string) {
  return (
    textSource.test(path) &&
    !testPath.test(path) &&
    !integrationPath.test(path) &&
    !/(?:^|\/)(?:docs?|examples?|scripts|\.github)\//i.test(path)
  );
}

export const fileRules: FileRule[] = [
  {
    signals: [
      "frontend_framework",
      "backend_framework",
      "database_dependency",
      "linting",
      "type_checking",
      "monorepo",
    ],
    limit: 20,
    matches: (_path, name) => packageManifest.test(name),
    inspect: inspectManifest,
  },
  {
    signals: ["ci_cd", "linting", "type_checking"],
    limit: 8,
    matches: (path) => ciPath.test(path),
    inspect: (path, text) => {
      if (
        /\.github\/workflows\//i.test(path) &&
        !/^jobs:[ \t]*(?:#.*)?$/m.test(text)
      )
        return [];
      const enabled = enabledWorkflow(text);
      const commands = workflowCommands(enabled);
      const actions = [
        ...enabled.matchAll(/^\s*(?:-\s*)?uses:\s*([\w./-]+)@\S+/gim),
      ];
      if (
        !commands.length &&
        !actions.some(
          ([, name]) =>
            !/^actions\/(?:checkout|setup-[\w-]+|cache)$/i.test(name),
        )
      )
        return [];
      const findings: Finding[] = [{ signal: "ci_cd" }];
      addCommands(findings, commands);
      return findings;
    },
  },
  {
    signals: ["dockerfile"],
    limit: 8,
    matches: (_path, name) =>
      /^(?:dockerfile|containerfile)(?:[.-].+)?$/i.test(name),
    inspect: (_path, text) =>
      /^\s*FROM\s+\S+/im.test(text) && dockerSteps(text)
        ? [{ signal: "dockerfile" }]
        : [],
  },
  {
    signals: ["compose", "database_dependency"],
    limit: 8,
    matches: (_path, name) =>
      /^(?:docker-)?compose(?:[.-][^.]+)?\.ya?ml$/i.test(name),
    inspect: (_path, text) => {
      const services = composeServices(text);
      if (
        !/^[ \t]+(?:image|build)[ \t]*:[ \t]*(?![ \t]*(?:null|~|\{\}|\[\]|["']{2})[ \t]*$)[^#\s].*$|^[ \t]+build:[ \t]*\r?\n[ \t]+context:[ \t]*[^#\s]+/im.test(
          services,
        )
      )
        return [];
      const findings: Finding[] = [{ signal: "compose" }];
      for (const [, image] of services.matchAll(
        /^\s+image\s*:\s*["']?(?:[\w.-]+\/)*(postgres|mysql|mariadb|mongo)(?=[:@"'\s]|$)/gim,
      )) {
        const name = image.toLowerCase();
        const value =
          name === "mongo"
            ? "MongoDB"
            : name === "mariadb"
              ? "MariaDB"
              : databases.get(name);
        if (value) findings.push({ signal: "database_dependency", value });
      }
      return findings;
    },
  },
  {
    signals: ["unit_tests"],
    limit: 12,
    matches: (path) =>
      textSource.test(path) &&
      testPath.test(path) &&
      !integrationPath.test(path),
    inspect: (_path, text) =>
      hasTestAssertion(text) ? [{ signal: "unit_tests" }] : [],
  },
  {
    signals: ["integration_tests"],
    limit: 12,
    matches: (path) => textSource.test(path) && integrationPath.test(path),
    inspect: (_path, text) =>
      hasTestAssertion(text) ? [{ signal: "integration_tests" }] : [],
  },
  {
    signals: ["database_schema"],
    limit: 8,
    matches: (path) => dbSchema.test(path) && !dbMigration.test(path),
    inspect: inspectDatabase,
  },
  {
    signals: ["database_migrations"],
    limit: 8,
    matches: (path) => dbMigration.test(path),
    inspect: inspectDatabase,
  },
  {
    signals: ["linting", "type_checking"],
    limit: 12,
    matches: (_path, name) => lintConfig.test(name) || typeConfig.test(name),
    inspect: (path, text) =>
      lintConfig.test(path.split("/").at(-1)!)
        ? /\b(?:extends|rules|plugins|languageOptions|linter|select|ignore|load-plugins)\b\s*["']?\s*[:=]\s*(?!\{\s*\}|\[\s*\])\S|\b(?:import|require)\b[^\n]*(?:eslint|biome)/i.test(
            text,
          )
          ? [{ signal: "linting" }]
          : []
        : /(?:extends|typeCheckingMode)["']?\s*:\s*["'][^"']|compilerOptions["']?\s*:\s*\{\s*["']?\w|\[mypy\]\s*\n\s*\w+\s*=/i.test(
              text,
            )
          ? [{ signal: "type_checking" }]
          : [],
  },
  {
    signals: ["readme", "architecture_docs"],
    limit: 12,
    matches: (path, name) =>
      readmePath.test(name) ||
      (docs.test(path) &&
        /(?:^|\/)(?:docs?|architecture|adr)(?:\/|$)|(?:^|\/)(?:architecture|design|adr[-_][^/]+)\./i.test(
          path,
        )),
    inspect: (path, text) => {
      if (!hasDocumentation(text)) return [];
      const findings: Finding[] = [];
      if (readmePath.test(path.split("/").at(-1)!))
        findings.push({ signal: "readme" });
      if (
        /(?:^|\/)(?:architecture(?:\.|\/)|design\.|adr(?:\/|[-_]))/i.test(
          path,
        ) ||
        /^\s*#+\s*(?:architecture|system design|design decisions)\b/im.test(
          text,
        )
      )
        findings.push({ signal: "architecture_docs" });
      return findings;
    },
  },
  {
    signals: ["monorepo"],
    limit: 8,
    matches: (_path, name) =>
      /^(?:pnpm-workspace\.ya?ml|lerna\.json)$/i.test(name),
    inspect: (path, text) => {
      if (/\.ya?ml$/i.test(path))
        return /^packages:[ \t]*\r?\n[ \t]+-\s*['"]?[\w./*]/m.test(text)
          ? [{ signal: "monorepo" }]
          : [];
      try {
        const { data } = z
          .object({ packages: z.array(z.string().trim().min(1)).min(1) })
          .safeParse(JSON.parse(text));
        return data ? [{ signal: "monorepo" }] : [];
      } catch {
        throw new InvalidManifestError();
      }
    },
  },
  {
    signals: ["api_routes"],
    limit: 32,
    matches: isImplementationSource,
    inspect: inspectRoutes,
  },
];
