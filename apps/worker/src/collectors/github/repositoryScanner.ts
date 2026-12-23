import { createHash } from "node:crypto";
import {
  RepositoryEvidenceSchema,
  type RepositoryEvidence,
} from "@devrank/contracts";
import { z } from "zod";
import type { SampleLimits } from "../../code-analysis/sample";
import { GithubRequestError, type GithubClient } from "./client";
import {
  analyzeRepository,
  githubTreeSchema,
  gitShaSchema,
  maxBlobBytes,
  requestIssue,
  type ScanIssue,
} from "./repositoryAnalyzer";
import type { RepositoryAnalysisCache } from "./repositoryAnalysisCache";
import type {
  GithubRepository,
  GithubRepositoryEvidence,
  RepositoryExclusion,
} from "./schemas";

const branchHeadSchema = z.object({
  sha: gitShaSchema,
  commit: z.object({ tree: z.object({ sha: gitShaSchema }) }),
});

const blobSchema = z.object({
  sha: gitShaSchema,
  size: z.number().int().nonnegative().max(maxBlobBytes),
  content: z.string(),
  encoding: z.literal("base64"),
});

export async function scanGithubRepository(
  client:
    | GithubClient
    | {
        head: { sha: string; commit: { tree: { sha: string } } };
        inventory: z.infer<typeof githubTreeSchema>;
        blob: (sha: string) => Promise<unknown>;
      },
  repo: Pick<GithubRepository, "size" | "fork" | "is_template">,
  metadata: GithubRepositoryEvidence,
  record: {
    candidateProfileId: string;
    collectionRunId: string;
    now: () => Date;
  },
  acceptedTrees: ReadonlyMap<string, string>,
  cache?: RepositoryAnalysisCache,
  sampleLimits?: SampleLimits,
) {
  const base = `/repos/${metadata.repoFullName}` as const;
  const source = {
    defaultBranch: metadata.defaultBranch,
    repoUrl: metadata.repoUrl,
    commitSha: null as string | null,
    treeSha: null as string | null,
  };
  const issues: ScanIssue[] = [];
  let inventory: Pick<
    z.infer<typeof githubTreeSchema>,
    "truncated" | "tree"
  > | null = null;
  let deduplicationKey: string | null = null;

  function exclude(
    reason: RepositoryExclusion["reason"],
    files?: NonNullable<RepositoryExclusion["provenance"]["files"]>,
    duplicateOf?: string,
  ) {
    const exclusion: RepositoryExclusion = {
      githubRepositoryId: metadata.githubRepositoryId,
      repoFullName: metadata.repoFullName,
      reason,
      provenance: {
        repoUrl: source.repoUrl,
        defaultBranch: source.defaultBranch,
        ...(source.commitSha && { commitSha: source.commitSha }),
        ...(source.treeSha && { treeSha: source.treeSha }),
        ...(files && { files }),
      },
      ...(deduplicationKey && { deduplicationKey }),
      ...(duplicateOf && { duplicateOf }),
    };
    return { exclusion, scan: null, sourceSignature: null, commitSha: null };
  }

  async function read<T>(path: `/${string}`, schema: z.ZodType<T>) {
    if (!("request" in client))
      throw new GithubRequestError(200, "invalid_response");
    const { data } = await client.request(path);
    const result = schema.safeParse(data);
    if (!result.success) throw new GithubRequestError(200, "invalid_response");
    return result.data;
  }

  try {
    if (metadata.defaultBranch === "." || metadata.defaultBranch === "..")
      throw new GithubRequestError(200, "invalid_response");
    const branchRef = encodeURIComponent(`heads/${metadata.defaultBranch}`);
    const head =
      "head" in client
        ? client.head
        : await read(
            `${base}/commits/${branchRef}?per_page=1`,
            branchHeadSchema,
          );
    source.commitSha = head.sha;
    source.treeSha = head.commit.tree.sha;
    deduplicationKey = `github-tree:${source.treeSha.toLowerCase()}`;
    const duplicateOf = acceptedTrees.get(deduplicationKey);
    if (duplicateOf) return exclude("duplicate_tree", undefined, duplicateOf);
  } catch (error) {
    if (
      error instanceof GithubRequestError &&
      error.status === 409 &&
      repo.size === 0
    ) {
      inventory = { tree: [], truncated: false };
    } else {
      issues.push(requestIssue("head", error));
    }
  }

  async function loadAnalysis() {
    if (source.treeSha) {
      try {
        const tree =
          "inventory" in client
            ? client.inventory
            : await read(
                `${base}/git/trees/${source.treeSha}?recursive=1`,
                githubTreeSchema,
              );
        if (tree.sha !== source.treeSha)
          throw new GithubRequestError(200, "invalid_response");
        inventory = tree;
      } catch (error) {
        issues.push(requestIssue("tree", error));
      }
    }
    const analysis = await analyzeRepository(
      inventory,
      async (file) => {
        const blob =
          "blob" in client
            ? blobSchema.safeParse(await client.blob(file.sha)).data
            : await read(`${base}/git/blobs/${file.sha}`, blobSchema);
        if (!blob) throw new GithubRequestError(200, "invalid_response");
        const encoded = blob.content.replace(/\s+/g, "");
        const decoded = Buffer.from(encoded, "base64");
        if (
          file.sha !== blob.sha ||
          (file.size !== undefined && file.size !== blob.size) ||
          decoded.length !== blob.size ||
          decoded.toString("base64") !== encoded
        )
          throw new GithubRequestError(200, "invalid_response");
        const objectSha = createHash("sha1")
          .update(`blob ${decoded.length}\0`)
          .update(decoded)
          .digest("hex");
        if (objectSha !== blob.sha)
          throw new GithubRequestError(200, "invalid_response");
        try {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(
            decoded,
          );
          if (text.includes("\0")) throw new Error();
          return text;
        } catch {
          throw new GithubRequestError(200, "invalid_response");
        }
      },
      source,
      issues,
      sampleLimits,
    );
    return { ...analysis, scannedAt: record.now().toISOString() };
  }

  const scan =
    cache && source.commitSha && source.treeSha
      ? await cache(
          {
            repositoryId: metadata.githubRepositoryId,
            repoFullName: metadata.repoFullName,
            defaultBranch: metadata.defaultBranch,
            commitSha: source.commitSha,
            treeSha: source.treeSha,
          },
          loadAnalysis,
        )
      : await loadAnalysis();

  if (scan.qualityExclusion)
    return exclude(scan.qualityExclusion.reason, scan.qualityExclusion.files);

  const qualityFlags = [...(scan.detectedSignals.qualityFlags ?? [])];
  if (repo.is_template) qualityFlags.push({ kind: "template_enabled" });
  const scanIssues = scan.detectedSignals.issues;
  const detectedSignals: RepositoryEvidence["detectedSignals"] = {
    ...scan.detectedSignals,
    ...(qualityFlags.length && { qualityFlags }),
    ...(metadata.commitCount === null && {
      issues: [
        { stage: "metadata", reason: "commit_count_unavailable" },
        ...(Array.isArray(scanIssues) ? scanIssues : []),
      ],
    }),
    commitCountIsLowerBound: metadata.commitCountIsLowerBound,
    deduplicationKey,
  };

  let evidence: RepositoryEvidence | null = null;
  if (
    metadata.commitCount !== null &&
    scan.qualityScore !== null &&
    deduplicationKey
  ) {
    const id = createHash("sha256")
      .update(
        JSON.stringify([
          record.candidateProfileId,
          record.collectionRunId,
          deduplicationKey,
        ]),
      )
      .digest("hex");
    evidence = RepositoryEvidenceSchema.parse({
      id,
      candidateProfileId: record.candidateProfileId,
      collectionRunId: record.collectionRunId,
      repoFullName: metadata.repoFullName,
      repoUrl: metadata.repoUrl,
      description: metadata.description,
      primaryLanguage: metadata.primaryLanguage,
      stars: metadata.stars,
      forks: metadata.forks,
      isFork: repo.fork,
      commitCount: metadata.commitCount,
      lastPushedAt: metadata.lastPushedAt,
      detectedSignals,
      qualityScore: scan.qualityScore,
      isDuplicate: false,
      createdAt: scan.scannedAt,
    });
  }

  return {
    exclusion: null,
    sourceSignature: scan.sourceSignature,
    commitSha: source.commitSha,
    scan: {
      scannedAt: scan.scannedAt,
      repoFullName: metadata.repoFullName,
      qualityScore: scan.qualityScore,
      deduplicationKey,
      detectedSignals,
      evidence,
    },
  };
}
