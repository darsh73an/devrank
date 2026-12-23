"use client";

import { useRef } from "react";
import {
  PLATFORM_METADATA,
  type EvidenceProvenance,
  type EvidenceTrust,
  type ReportPlatformMetricsSchema,
} from "@devrank/contracts";
import {
  EvidenceAgeWarning,
  EvidenceBadge,
  VerifiedOwnership,
} from "../../../../components/EvidenceTrust";
import { Badge, Button } from "../../../../components/ui";
import type { Report } from "./data";
import {
  RepositoryQualityExclusions,
  RepositoryQualityFlags,
} from "./RepositoryQuality";
import { evidenceSignalLabel } from "./evidence-labels";
import {
  githubFile,
  linkStyle,
  muted,
  reportDate,
  scoreText,
} from "./score-format";

const metricLabels = {
  problemsSolved: "Problems solved",
  easySolved: "Easy",
  mediumSolved: "Medium",
  hardSolved: "Hard",
  contestsParticipated: "Contests",
  contestRating: "Rating",
  publicRepositoryCount: "Public repositories",
  eligibleRepositoryCount: "Eligible repositories",
  commitCount: "Commits",
} as const;

function Metrics({
  values,
}: {
  values: ReturnType<typeof ReportPlatformMetricsSchema.parse>;
}) {
  const entries = (
    Object.keys(metricLabels) as Array<keyof typeof metricLabels>
  ).filter((key) => values[key] !== undefined);
  if (!entries.length)
    return <p className={`text-xs ${muted}`}>No metric values available.</p>;
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {entries.map((key) => {
        const value = values[key];
        const lowerBound =
          (key === "problemsSolved" && values.problemsSolvedIsLowerBound) ||
          (key === "commitCount" && values.commitCountIsLowerBound);
        return (
          <div key={key} className="flex items-baseline gap-1.5">
            <dt className={muted}>{metricLabels[key]}</dt>
            <dd className="font-medium tabular-nums">
              {value == null
                ? "Unavailable"
                : `${lowerBound ? "≥ " : ""}${scoreText(value)}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ObservationBadges({
  trust,
  fallback,
}: {
  trust?: EvidenceTrust;
  fallback: EvidenceProvenance | null;
}) {
  return (
    <>
      <EvidenceBadge
        label={(trust ? trust.provenance : fallback) ?? "unavailable"}
      />
      {trust?.freshness === "stale" && <EvidenceBadge label="stale" />}
      <EvidenceAgeWarning warning={trust?.staleWarning} />
    </>
  );
}

export function EvidenceDrawer({ evidence }: { evidence: Report["evidence"] }) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Inspect evidence
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="evidence-title"
        className="evidence-drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-2xl overflow-y-auto overscroll-contain border-l border-line bg-canvas p-0 text-foreground backdrop:bg-scrim/50"
      >
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
          <h2 id="evidence-title" className="text-lg font-semibold">
            Evidence for this assessment
          </h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => dialog.current?.close()}
          >
            Close evidence
          </Button>
        </header>
        <div className="space-y-4 px-4 py-4">
          <section className="drawer-section ui-card space-y-2 p-4">
            <h3 className="text-sm font-semibold">Platform observations</h3>
            {!!evidence.verifiedOwnershipPlatforms.length && (
              <div className="space-y-1">
                <p className={`text-xs ${muted}`}>
                  Account ownership at assessment time
                </p>
                <VerifiedOwnership
                  platforms={evidence.verifiedOwnershipPlatforms}
                />
              </div>
            )}
            {!evidence.platformSnapshots.length &&
              !evidence.codingObservations.length && (
                <p className={`text-sm ${muted}`}>
                  No platform observations recorded.
                </p>
              )}
            {evidence.platformSnapshots.map((snapshot) => (
              <article
                key={snapshot.id}
                className="space-y-1 rounded-md border border-line px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm">
                    {PLATFORM_METADATA[snapshot.platform].displayName}
                  </h4>
                  <ObservationBadges
                    trust={snapshot.evidenceTrust}
                    fallback={snapshot.origin}
                  />
                  {snapshot.fetchedAt && (
                    <time
                      className={`text-xs ${muted}`}
                      dateTime={snapshot.fetchedAt}
                    >
                      {reportDate(snapshot.fetchedAt)}
                    </time>
                  )}
                </div>
                <Metrics
                  values={
                    evidence.codingObservations.find(
                      ({ snapshotId }) => snapshotId === snapshot.id,
                    )?.metrics ?? snapshot.metrics
                  }
                />
              </article>
            ))}
            {evidence.codingObservations
              .filter(({ snapshotId }) => !snapshotId)
              .map((observation) => (
                <article
                  key={`${observation.platform}-${observation.origin}`}
                  className="space-y-1 rounded-md border border-line px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm">
                      {PLATFORM_METADATA[observation.platform].displayName}
                    </h4>
                    <ObservationBadges
                      trust={observation.evidenceTrust}
                      fallback={observation.origin}
                    />
                  </div>
                  <Metrics values={observation.metrics} />
                </article>
              ))}
          </section>
          <section className="drawer-section ui-card space-y-2 p-4">
            <h3 className="text-sm font-semibold">
              Repositories and pinned files
            </h3>
            {!evidence.repositoryEvidences.length && (
              <p className={`text-sm ${muted}`}>
                No repository evidence recorded.
              </p>
            )}
            {evidence.repositoryEvidences.map((repository) => {
              const { id, repoFullName, status, provenance } = repository;
              const commit = githubFile(
                repoFullName,
                provenance?.commitSha ?? null,
                undefined,
                provenance?.source === "gitlab_rest",
              );
              return (
                <details
                  key={id}
                  className="rounded-md border border-line px-3 py-2"
                >
                  <summary className="cursor-pointer break-all text-sm font-medium">
                    {provenance?.source === "gitlab_rest" ? "GitLab · " : ""}
                    {repoFullName}{" "}
                    <ObservationBadges
                      trust={repository.evidenceTrust}
                      fallback={
                        status === "unavailable" ? null : repository.origin
                      }
                    />
                    {status !== "unavailable" && (
                      <Badge>
                        {status === "empty" ? "Empty scan" : `${status} scan`}
                      </Badge>
                    )}
                  </summary>
                  <div className="mt-2 space-y-2">
                    <p className={`text-xs ${muted}`}>
                      {commit ? (
                        <a
                          href={commit}
                          target="_blank"
                          rel="noreferrer"
                          className={linkStyle}
                        >
                          Commit {provenance?.commitSha?.slice(0, 12)}
                        </a>
                      ) : (
                        "Commit reference unavailable"
                      )}
                    </p>
                    {repository.gitlabProject && (
                      <p className={`break-words text-xs ${muted}`}>
                        {repository.gitlabProject.primaryLanguage ??
                          "Language unavailable"}{" "}
                        ·{" "}
                        {repository.gitlabProject.projectCommitCountIsLowerBound
                          ? "≥ "
                          : ""}
                        {repository.gitlabProject.projectCommitCount} project
                        commits · Last activity{" "}
                        {reportDate(repository.gitlabProject.lastActivityAt)}.
                        Commit authorship unavailable.
                      </p>
                    )}
                    {!!repository.qualityFlags?.length && (
                      <RepositoryQualityFlags
                        gitlab={provenance?.source === "gitlab_rest"}
                        repo={repoFullName}
                        commit={provenance?.commitSha ?? null}
                        flags={repository.qualityFlags}
                      />
                    )}
                    {provenance?.files.length ? (
                      <ul className="divide-y divide-line-muted text-sm">
                        {provenance.files.map(
                          ({ path, signal, basis, blobSha }, index) => {
                            const href = githubFile(
                              repoFullName,
                              provenance.commitSha,
                              path,
                              provenance.source === "gitlab_rest",
                            );
                            return (
                              <li
                                key={`${blobSha}-${signal}-${index}`}
                                className="py-1.5"
                              >
                                <span className="font-medium">
                                  {evidenceSignalLabel(signal) ?? signal}
                                </span>
                                <span className={`ml-2 text-xs ${muted}`}>
                                  {basis === "file_contents"
                                    ? "File contents"
                                    : "Tree path"}
                                </span>
                                <div className="break-all text-xs">
                                  {href ? (
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noreferrer"
                                      className={linkStyle}
                                    >
                                      {path}
                                    </a>
                                  ) : (
                                    path
                                  )}
                                </div>
                              </li>
                            );
                          },
                        )}
                      </ul>
                    ) : (
                      <p className={`text-sm ${muted}`}>
                        No file citations available.
                      </p>
                    )}
                  </div>
                </details>
              );
            })}
            {!!evidence.repositoryQualityExclusions?.length && (
              <RepositoryQualityExclusions
                exclusions={evidence.repositoryQualityExclusions}
              />
            )}
          </section>
          <section className="drawer-section ui-card space-y-2 p-4">
            <h3 className="text-sm font-semibold">Deployment checks</h3>
            {!evidence.deploymentVerifications.length && (
              <p className={`text-sm ${muted}`}>
                No deployment checks recorded.
              </p>
            )}
            <ul className="space-y-2">
              {evidence.deploymentVerifications.map(
                ({
                  id,
                  url,
                  status,
                  verifiedAt,
                  httpStatus,
                  evidenceTrust,
                }) => (
                  <li
                    key={id}
                    className="rounded-md border border-line px-3 py-2"
                  >
                    <p className="break-all text-sm font-medium">{url}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ObservationBadges
                        trust={evidenceTrust}
                        fallback={status === "unavailable" ? null : "fetched"}
                      />
                      {status === "verified_reachability" && (
                        <span className="inline-flex flex-wrap items-center gap-1 text-xs">
                          Reachability <EvidenceBadge label="verified" />
                        </span>
                      )}
                    </div>
                    <p className={`flex flex-wrap gap-x-2 text-xs ${muted}`}>
                      {status === "observed_failure" && (
                        <span>Observed failure</span>
                      )}
                      {httpStatus != null && <span>HTTP {httpStatus}</span>}
                      {verifiedAt && (
                        <time dateTime={verifiedAt}>
                          {reportDate(verifiedAt)}
                        </time>
                      )}
                    </p>
                  </li>
                ),
              )}
            </ul>
          </section>
        </div>
      </dialog>
    </>
  );
}
