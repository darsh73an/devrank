import { createHash } from "node:crypto";
import type { RepositoryQualityFlag } from "@devrank/contracts";
import { z } from "zod";
import { GithubRequestError, type GithubClient } from "./client";
import {
  placeholderText,
  starterHousekeeping,
  starterManifest,
  starterReadme,
  starterSource,
} from "./repositoryQuality";
import { isImplementationSource } from "./repositorySignals";
import type { GithubRepositoryEvidence } from "./schemas";

const sha = z.string().regex(/^[a-f0-9]{40}$/i);
export const sourceSignatureSchema = z.object({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  sourceBlobs: z.number().int().min(3).max(32),
  files: z.array(z.object({ path: z.string().min(1), blobSha: sha })).length(3),
});

type SourceFile = { path: string; sha: string; size?: number };

export function inspectSourceQuality(
  tracked: readonly (SourceFile & { type: string })[],
  readable: readonly SourceFile[],
  textFor: (file: SourceFile) => string | undefined,
  stripComments: (text: string) => string,
) {
  const flags: RepositoryQualityFlag[] = [];
  const files = readable.filter(({ path }) => isImplementationSource(path));
  const sources = files.flatMap((file) => {
    const raw = textFor(file);
    return raw === undefined ? [] : [{ ...file, raw }];
  });
  const cite = ({ path, sha: blobSha }: SourceFile) => ({ path, blobSha });
  const readablePaths = new Set(readable.map(({ path }) => path));
  const manifest = readable.find(({ path }) => path === "package.json");
  const scaffold =
    manifest && starterManifest(textFor(manifest) ?? "") ? manifest : undefined;
  const authored = sources.filter(
    ({ path, raw }) =>
      !/(?:^|[./_-])(?:generated|min|bundle)(?:[./_-]|$)/i.test(path) &&
      !/@generated|do not edit|automatically generated/i.test(
        raw.slice(0, 1024),
      ),
  );

  const stubCitations = sources.length ? sources : scaffold ? [scaffold] : [];

  // A narrow positive match for throwaway scaffolding. Other files may carry
  // implementation in languages or formats the scanner cannot analyze.
  const literalStub =
    /^(?:(?:console\.log|print|puts)\(\s*(?:"[^"\\\r\n]*"|'[^'\\\r\n]*')\s*\)|export\s+const\s+\w+\s*=\s*(?:\d+|true|false|null|"[^"\\\r\n]*"|'[^'\\\r\n]*'))\s*;?$/;
  if (
    authored.length === files.length &&
    stubCitations.length > 0 &&
    sources.length <= 3 &&
    sources.every(({ raw }) => {
      const text = stripComments(raw).trim();
      return (
        !text ||
        placeholderText(text) ||
        starterSource(text) ||
        literalStub.test(text)
      );
    })
  ) {
    const paths = new Set(sources.map(({ path }) => path));
    const ancillary = tracked.every((file) => {
      const { path, type, size } = file;
      if (type === "tree" || paths.has(path)) return true;
      if (type !== "blob" || size === undefined || !readablePaths.has(path))
        return false;
      if (starterHousekeeping(path)) return true;
      if (path === "package.json") return !!scaffold;
      const text = textFor(file)?.trim();
      return (
        /^readme(?:\.[^.]+)?$/i.test(path) &&
        text !== undefined &&
        (!text || starterReadme(text))
      );
    });
    if (ancillary)
      flags.push({
        kind: "trivial_implementation",
        files: stubCitations.map(cite),
      });
  }

  if (sources.length !== files.length) return { flags, sourceSignature: null };
  const groups = new Map<string, SourceFile[]>();
  for (const file of authored) {
    const text = stripComments(file.raw).trim();
    if (
      Buffer.byteLength(text) < 80 ||
      placeholderText(text) ||
      starterSource(text)
    )
      continue;
    const group = groups.get(file.sha) ?? [];
    group.push(file);
    groups.set(file.sha, group);
  }
  const largestGroup = [...groups.values()].sort(
    (a, b) => b.length - a.length,
  )[0];
  if (
    largestGroup &&
    largestGroup.length >= 5 &&
    largestGroup.length * 5 >= authored.length * 4
  )
    flags.push({
      kind: "repetitive_source",
      sourceFiles: authored.length,
      matchingFiles: largestGroup.length,
      files: largestGroup.slice(0, 5).map(cite),
    });

  const blobs = [...groups.keys()].sort();
  return {
    flags,
    sourceSignature:
      blobs.length >= 3
        ? {
            digest: createHash("sha256")
              .update(JSON.stringify(blobs))
              .digest("hex"),
            sourceBlobs: blobs.length,
            files: blobs.slice(0, 3).map((blob) => cite(groups.get(blob)![0])),
          }
        : null,
  };
}

const historyLimit = 12;
const commitHistory = z
  .array(
    z.object({
      sha,
      commit: z.object({ tree: z.object({ sha }) }),
      parents: z.array(z.object({ sha })),
    }),
  )
  .max(historyLimit);

export async function inspectCommitDiversity(
  client: GithubClient,
  metadata: GithubRepositoryEvidence,
  commitSha: string,
): Promise<RepositoryQualityFlag | undefined> {
  const {
    commitCount,
    commitCountIsLowerBound,
    latestCommitSha,
    repoFullName,
  } = metadata;
  if (commitCount === null || commitCount < 6) return;
  const query = new URLSearchParams({
    sha: commitSha,
    author: repoFullName.split("/")[0],
    per_page: String(historyLimit),
  });
  try {
    const { data, headers } = await client.request(
      `/repos/${repoFullName}/commits?${query}`,
    );
    const commits = commitHistory.safeParse(data).data;
    if (
      !commits ||
      new Set(commits.map(({ sha }) => sha)).size !== commits.length
    )
      return;
    let comparedPairs = 0;
    let unchangedPairs = 0;
    for (let i = 0; i < commits.length - 1; i++) {
      const newer = commits[i];
      const older = commits[i + 1];
      if (newer.parents.length !== 1 || newer.parents[0].sha !== older.sha)
        continue;
      comparedPairs++;
      if (newer.commit.tree.sha === older.commit.tree.sha) unchangedPairs++;
    }
    if (comparedPairs < 5 || unchangedPairs * 5 < comparedPairs * 4) return;
    return {
      kind: "limited_commit_diversity",
      comparedPairs,
      unchangedPairs,
      sampleHeadSha: commits[0].sha,
      completeAuthoredChain:
        !commitCountIsLowerBound &&
        commits.length === commitCount &&
        commits[0].sha === latestCommitSha &&
        comparedPairs === commits.length - 1 &&
        // Require clear pagination evidence for the bounded sample.
        !headers.has("link"),
    };
  } catch (error) {
    if (!(error instanceof GithubRequestError)) throw error;
    // History is optional quality evidence. The underlying scan remains usable.
  }
}
