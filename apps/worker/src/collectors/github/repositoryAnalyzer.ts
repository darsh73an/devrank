import { RepositoryDetectedSignalsSchema } from "@devrank/contracts";
import { z } from "zod";
import { buildCodeSample, type SampleLimits } from "../../code-analysis/sample";
import { GithubRequestError, type GithubFailureReason } from "./client";
import {
  placeholderText,
  repositoryQualityExclusion,
  starterSource,
} from "./repositoryQuality";
import { inspectSourceQuality } from "./repositoryQualitySignals";
import {
  fileRules,
  hasProjectManifest,
  InvalidManifestError,
  signalWeights,
  type Finding,
  type Signal,
} from "./repositorySignals";

export const maxBlobBytes = 64 * 1024;
export const gitShaSchema = z.string().regex(/^[a-f0-9]{40}$/i);

const treeEntrySchema = z.object({
  path: z
    .string()
    .min(1)
    .refine(
      (path) =>
        Buffer.from(path).toString("utf8") === path &&
        !path.includes("\0") &&
        path
          .split("/")
          .every((segment) => segment && segment !== "." && segment !== ".."),
    ),
  mode: z.string(),
  type: z.enum(["blob", "tree", "commit"]),
  size: z.number().int().nonnegative().optional(),
  sha: gitShaSchema,
});

export const githubTreeSchema = z
  .object({
    sha: gitShaSchema,
    truncated: z.boolean(),
    tree: z.array(treeEntrySchema),
  })
  .refine(
    ({ tree }) => new Set(tree.map(({ path }) => path)).size === tree.length,
  );

type TreeEntry = z.infer<typeof treeEntrySchema>;
type Inventory = Pick<z.infer<typeof githubTreeSchema>, "tree" | "truncated">;

type Source = {
  defaultBranch: string;
  repoUrl: string;
  commitSha: string | null;
  treeSha: string | null;
};

export type ScanIssue = {
  stage: "head" | "tree" | "blob" | "metadata";
  reason:
    | GithubFailureReason
    | "truncated_tree"
    | "file_limit"
    | "file_too_large"
    | "commit_count_unavailable";
  path?: string;
  httpStatus?: number;
  retryAt?: string;
  affectedSignals?: readonly Signal[];
  skippedFiles?: number;
};

export function requestIssue(
  stage: ScanIssue["stage"],
  error: unknown,
  path?: string,
): ScanIssue {
  if (!(error instanceof GithubRequestError)) throw error;
  return {
    stage,
    reason: error.reason,
    httpStatus: error.status,
    ...(path === undefined ? {} : { path }),
    ...(error.retryAt ? { retryAt: error.retryAt.toISOString() } : {}),
  };
}

type Citation = Finding & {
  path: string;
  blobSha: string;
  url: string | null;
  basis: "file_contents" | "tree_path";
  evidenceKey: string;
};

const signals = Object.keys(signalWeights) as Signal[];
const ignoredPath =
  /(?:^|\/)(?:node_modules|vendor|dist|build|coverage|\.next|\.venv|__pycache__|fixtures|snapshots)(?:\/|$)/i;

function stripComments(text: string) {
  return text
    .replace(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      (token) => (token.startsWith("/") ? token.replace(/[^\n]/g, " ") : token),
    )
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:#|--)/.test(line))
    .join("\n");
}

function regularFiles(inventory: Inventory | null) {
  return (inventory?.tree ?? [])
    .filter(
      (entry) =>
        entry.type === "blob" &&
        /^100(?:644|755)$/.test(entry.mode) &&
        entry.size !== 0 &&
        !ignoredPath.test(entry.path),
    )
    .sort(
      (a, b) =>
        a.path.split("/").length - b.path.split("/").length ||
        (a.path < b.path ? -1 : a.path === b.path ? 0 : 1),
    );
}

function layoutEvidence(files: TreeEntry[]) {
  const layers = new Map<string, Map<string, TreeEntry>>();
  for (const file of files) {
    const match =
      /^((?:[^/]+\/)*?)(routes|controllers|services|repositories|models|domain|infrastructure|components|views)\/.+\.(?:[cm]?[jt]sx?|py|java|kt|go|rb|cs|vue)$/i.exec(
        file.path,
      );
    if (!match) continue;
    const [, root, layer] = match;
    const project = layers.get(root) ?? new Map<string, TreeEntry>();
    if (!project.has(layer.toLowerCase()))
      project.set(layer.toLowerCase(), file);
    layers.set(root, project);
  }
  return (
    [...layers.values()].find((project) => project.size > 1)?.values() ?? []
  );
}

function workspaceEvidence(
  files: TreeEntry[],
  textFor: (file: TreeEntry) => string | undefined,
) {
  const workspaces = new Map<string, TreeEntry>();
  for (const file of files) {
    const match =
      /^((?:apps|packages|services|libs)\/[^/]+|frontend|backend)\/(?:package\.json|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle(?:\.kts)?)$/i.exec(
        file.path,
      );
    if (!match) continue;
    const text = textFor(file);
    if (!text || !hasProjectManifest(file.path, stripComments(text))) continue;
    const root = match[1];
    if (!workspaces.has(root)) workspaces.set(root, file);
    if (workspaces.size === 2) return [...workspaces.values()];
  }
  return [];
}

export async function analyzeRepository(
  inventory: Inventory | null,
  read: (file: TreeEntry) => Promise<string>,
  source: Source,
  requestIssues: readonly ScanIssue[] = [],
  sampleLimits?: SampleLimits,
) {
  const files = regularFiles(inventory);
  const citations = new Map<string, Citation>();
  const rejectedFiles = new Map<
    string,
    {
      path: string;
      blobSha: string;
      reason: "placeholder_content" | "unsupported_signal";
    }
  >();
  const issues = [...requestIssues];
  const incomplete = new Set<Signal>();
  const gitlab = source.repoUrl.startsWith("https://gitlab.com/");
  const texts = new Map<string, string | GithubRequestError>();

  function cite(
    file: TreeEntry,
    finding: Finding,
    basis: Citation["basis"] = "file_contents",
  ) {
    const evidenceKey = JSON.stringify([
      finding.signal,
      finding.value ?? null,
      file.sha,
      basis === "tree_path" ? file.path : null,
    ]);
    if (citations.has(evidenceKey)) return;
    citations.set(evidenceKey, {
      ...finding,
      evidenceKey,
      path: file.path,
      blobSha: file.sha,
      basis,
      url: source.commitSha
        ? `${source.repoUrl}${gitlab ? "/-" : ""}/blob/${source.commitSha}/${file.path.split("/").map(encodeURIComponent).join("/")}`
        : null,
    });
  }

  function textFor(file: Pick<TreeEntry, "sha" | "size">) {
    const value = texts.get(`${file.sha}:${file.size}`);
    return typeof value === "string" ? value : undefined;
  }

  function reject(
    file: TreeEntry,
    reason: "placeholder_content" | "unsupported_signal",
  ) {
    rejectedFiles.set(file.path, {
      path: file.path,
      blobSha: file.sha,
      reason,
    });
  }

  if (!inventory || inventory.truncated) {
    for (const signal of signals) incomplete.add(signal);
    if (inventory?.truncated)
      issues.push({ stage: "tree", reason: "truncated_tree" });
  }

  for (const rule of fileRules) {
    const matching = files.filter(({ path }) =>
      rule.matches(path, path.split("/").at(-1)!),
    );
    if (matching.length > rule.limit) {
      for (const signal of rule.signals) incomplete.add(signal);
      issues.push({
        stage: "blob",
        reason: "file_limit",
        affectedSignals: rule.signals,
        skippedFiles: matching.length - rule.limit,
      });
    }
    for (const file of matching.slice(0, rule.limit)) {
      try {
        if (file.size === undefined && !gitlab)
          throw new GithubRequestError(200, "invalid_response");
        if (file.size !== undefined && file.size > maxBlobBytes) {
          for (const signal of rule.signals) incomplete.add(signal);
          issues.push({
            stage: "blob",
            reason: "file_too_large",
            path: file.path,
            affectedSignals: rule.signals,
          });
          continue;
        }
        const key = `${file.sha}:${file.size}`;
        let raw = texts.get(key);
        if (raw === undefined) {
          raw = await read(file).catch((error: unknown) => {
            if (!(error instanceof GithubRequestError)) throw error;
            return error;
          });
          texts.set(key, raw);
        }
        if (raw instanceof GithubRequestError) throw raw;
        const text =
          rule.signals.includes("readme") ||
          /(?:^|\/)package\.json$/i.test(file.path)
            ? raw.trim()
            : stripComments(raw).trim();
        const placeholder =
          !text || placeholderText(text) || starterSource(text);
        const findings = placeholder ? [] : rule.inspect(file.path, text);
        if (placeholder) reject(file, "placeholder_content");
        else if (
          !findings.length &&
          !rule.signals.includes("api_routes") &&
          !rule.signals.includes("frontend_framework")
        )
          reject(file, "unsupported_signal");
        for (const finding of findings) cite(file, finding);
      } catch (error) {
        for (const signal of rule.signals) incomplete.add(signal);
        const failure =
          error instanceof InvalidManifestError
            ? new GithubRequestError(200, "invalid_response")
            : error;
        issues.push({
          ...requestIssue("blob", failure, file.path),
          affectedSignals: rule.signals,
        });
      }
    }
  }

  const projectFiles = files.filter((file) => {
    const raw = textFor(file);
    if (!raw) return false;
    const text = stripComments(raw).trim();
    return text && !placeholderText(text) && !starterSource(text);
  });
  for (const file of layoutEvidence(projectFiles))
    cite(file, { signal: "architecture_layout" }, "tree_path");
  if (incomplete.has("api_routes")) incomplete.add("architecture_layout");
  for (const file of workspaceEvidence(projectFiles, textFor))
    cite(file, { signal: "monorepo" }, "tree_path");

  const evidenceFiles = [...citations.values()];
  for (const { path } of evidenceFiles) rejectedFiles.delete(path);
  const observed = new Set(evidenceFiles.map(({ signal }) => signal));
  const has = (signal: Signal) => observed.has(signal);
  function values(...lookups: Signal[]) {
    return [
      ...new Set(
        evidenceFiles.flatMap(({ signal, value }) =>
          lookups.includes(signal) && value ? [value] : [],
        ),
      ),
    ].sort();
  }

  const scanStatus = !inventory
    ? "unavailable"
    : incomplete.size
      ? "partial"
      : inventory.tree.length
        ? "complete"
        : "empty";

  const sourceQuality =
    inventory && scanStatus === "complete"
      ? inspectSourceQuality(inventory.tree, files, textFor, stripComments)
      : null;
  const detectedSignals = RepositoryDetectedSignalsSchema.parse({
    ...(sourceQuality?.flags.length && { qualityFlags: sourceQuality.flags }),
    frontendFrameworks: values("frontend_framework"),
    backendFrameworks: values("backend_framework"),
    databases: values("database_dependency", "database_schema"),
    hasApiRoutes: has("api_routes"),
    hasDatabaseEvidence:
      has("database_dependency") ||
      has("database_schema") ||
      has("database_migrations"),
    hasDatabaseSchema: has("database_schema"),
    hasMigrations: has("database_migrations"),
    hasTests: has("unit_tests") || has("integration_tests"),
    hasUnitTests: has("unit_tests"),
    hasIntegrationTests: has("integration_tests"),
    hasCi: has("ci_cd"),
    hasDocker: has("dockerfile") || has("compose"),
    hasDockerfile: has("dockerfile"),
    hasCompose: has("compose"),
    hasReadme: has("readme"),
    hasLinting: has("linting"),
    hasTypeChecking: has("type_checking"),
    hasArchitectureDocs: has("architecture_docs"),
    hasArchitectureLayout: has("architecture_layout"),
    isMonorepo: has("monorepo"),
    signals: signals.filter(has),
    scanStatus,
    signalAvailability: Object.fromEntries(
      signals.map((signal) => [
        signal,
        has(signal)
          ? "present"
          : incomplete.has(signal)
            ? "unavailable"
            : "missing",
      ]),
    ),
    incompleteSignals: signals.filter((signal) => incomplete.has(signal)),
    qualityScoreIsLowerBound:
      scanStatus === "partial" &&
      [...incomplete].some((signal) => signalWeights[signal] > 0),
    provenance: {
      source: gitlab ? "gitlab_rest" : "github_rest",
      defaultBranch: source.defaultBranch,
      commitSha: source.commitSha,
      treeSha: source.treeSha,
      files: evidenceFiles,
    },
    rejectedFiles: [...rejectedFiles.values()],
    issues,
    ...(sampleLimits && {
      codeSample: buildCodeSample(
        projectFiles,
        textFor,
        stripComments,
        evidenceFiles,
        sampleLimits,
      ),
    }),
  });

  return {
    detectedSignals,
    sourceSignature: sourceQuality?.sourceSignature ?? null,
    qualityExclusion: repositoryQualityExclusion(inventory, (file) => {
      const raw = textFor(file);
      if (raw === undefined) return;
      if (/^(?:package\.json|readme(?:\.[^.]+)?)$/i.test(file.path))
        return raw.trim();
      return stripComments(raw).trim();
    }),
    qualityScore: inventory
      ? signals.reduce(
          (total, signal) => total + (has(signal) ? signalWeights[signal] : 0),
          0,
        )
      : null,
  };
}
