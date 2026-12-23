import type { RepositoryQualityFlag } from "@devrank/contracts";
import type { Report } from "./data";
import { githubFile, linkStyle, muted } from "./score-format";

function PinnedLink({
  gitlab,
  repo,
  commit,
  path,
}: {
  gitlab?: boolean;
  repo: string;
  commit: string | null;
  path?: string;
}) {
  const url = githubFile(repo, commit, path, gitlab);
  const label = path ?? `Commit ${commit?.slice(0, 12)}`;
  return url ? (
    <a className={linkStyle} href={url} target="_blank" rel="noreferrer">
      {label}
    </a>
  ) : (
    label
  );
}

function QualityFiles({
  gitlab,
  repo,
  commit,
  files,
}: {
  gitlab?: boolean;
  repo: string;
  commit: string | null;
  files?: readonly { path: string; blobSha: string }[];
}) {
  if (!files?.length) return null;
  return (
    <ul className="mt-1 break-all">
      {files.map(({ path, blobSha }) => (
        <li key={path}>
          <PinnedLink gitlab={gitlab} repo={repo} commit={commit} path={path} />{" "}
          <span className={muted}>Blob {blobSha.slice(0, 12)}</span>
        </li>
      ))}
    </ul>
  );
}

function describeFlag(flag: RepositoryQualityFlag) {
  switch (flag.kind) {
    case "template_enabled":
      return [
        "Template repository",
        "GitHub marks this repository as available for use as a template. This flag is advisory.",
      ];
    case "trivial_implementation":
      return [
        "Trivial implementation",
        "The complete scan found basic scaffolding with at most placeholder or literal-only source files. This repository contributes at most 10 points to each repository component and does not count toward the repository minimum.",
      ];
    case "repetitive_source":
      return [
        "Repeated source files",
        `${flag.matchingFiles} of ${flag.sourceFiles} inspected source files have identical contents. This flag is advisory.`,
      ];
    case "limited_commit_diversity":
      return [
        "Limited commit diversity",
        `${flag.unchangedPairs} of ${flag.comparedPairs} directly related commit pairs have identical Git trees. ${flag.completeAuthoredChain ? "Any GitHub activity contribution from this repository is reduced by 25%, up to 5 points." : "This sample is advisory."}`,
      ];
    case "shared_source":
      return [
        flag.matchingRepositories >= 3
          ? "Potential mass production"
          : "Shared source across repositories",
        `${flag.matchingRepositories} distinct repository trees share the same set of substantial inspected source files (${flag.sourceBlobs} distinct source blobs). Related repositories include ${flag.relatedRepositories.join(", ")}. Shared source can reflect intentional reuse. This flag is advisory.`,
      ];
  }
}

export function RepositoryQualityFlags({
  gitlab,
  repo,
  commit,
  flags,
}: {
  gitlab?: boolean;
  repo: string;
  commit: string | null;
  flags: readonly RepositoryQualityFlag[];
}) {
  return (
    <ul
      aria-label="Repository quality flags"
      className="space-y-2 rounded-md border border-line px-3 py-2 text-xs"
    >
      {flags.map((flag) => {
        const [label, reason] = describeFlag(flag);
        return (
          <li key={flag.kind}>
            <p className="font-semibold">{label}</p>
            <p className={muted}>{reason}</p>
            {"files" in flag && (
              <QualityFiles
                gitlab={gitlab}
                repo={repo}
                commit={commit}
                files={flag.files}
              />
            )}
            {flag.kind === "limited_commit_diversity" && (
              <p>
                History sample starts at{" "}
                <PinnedLink
                  gitlab={gitlab}
                  repo={repo}
                  commit={flag.sampleHeadSha}
                />
                .
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function RepositoryQualityExclusions({
  exclusions,
}: {
  exclusions: NonNullable<Report["evidence"]["repositoryQualityExclusions"]>;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">Excluded repository evidence</h4>
      <ul className="space-y-2">
        {exclusions.map(
          ({ platform, repoFullName, reason, duplicateOf, provenance }) => (
            <li
              key={`${platform ?? "github"}:${repoFullName}`}
              className="space-y-1 rounded-md border border-line px-3 py-2 text-xs"
            >
              <p className="break-all text-sm font-medium">{repoFullName}</p>
              <p className={muted}>
                {reason === "starter_template"
                  ? "Starter-only repository. The scanned files match basic starter scaffolding."
                  : `Exact duplicate Git tree${duplicateOf ? ` of ${duplicateOf}` : ""}. Identical trees count only once.`}
              </p>
              {provenance.commitSha && (
                <PinnedLink
                  gitlab={platform === "gitlab"}
                  repo={repoFullName}
                  commit={provenance.commitSha}
                />
              )}
              {reason === "duplicate_tree" && provenance.treeSha && (
                <p className={muted}>Tree {provenance.treeSha.slice(0, 12)}</p>
              )}
              <QualityFiles
                gitlab={platform === "gitlab"}
                repo={repoFullName}
                commit={provenance.commitSha ?? null}
                files={provenance.files}
              />
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
