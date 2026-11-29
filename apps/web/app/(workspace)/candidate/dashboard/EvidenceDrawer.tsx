"use client";

import { useRef } from "react";
import {
  PLATFORM_METADATA,
  type ReportPlatformMetricsSchema,
} from "@devrank/contracts";
import { Badge, Button } from "../../../../components/ui";
import type { Report } from "./data";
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
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-2xl overflow-y-auto border-l border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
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
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Platform observations</h3>
            {!!evidence.verifiedOwnershipPlatforms.length && (
              <p className={`text-xs ${muted}`}>
                Ownership verified at assessment time for{" "}
                {evidence.verifiedOwnershipPlatforms
                  .map((platform) => PLATFORM_METADATA[platform].displayName)
                  .join(", ")}
                . Self-reported metrics retain their original source.
              </p>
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
                className="space-y-1 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm">
                    {PLATFORM_METADATA[snapshot.platform].displayName}
                  </h4>
                  <Badge>
                    {snapshot.origin === "fetched"
                      ? "Fetched"
                      : "Self-reported"}
                  </Badge>
                  <time
                    className={`text-xs ${muted}`}
                    dateTime={snapshot.fetchedAt}
                  >
                    {reportDate(snapshot.fetchedAt)}
                  </time>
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
                  className="space-y-1 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm">
                      {PLATFORM_METADATA[observation.platform].displayName}
                    </h4>
                    <Badge>
                      {observation.origin === "fetched"
                        ? "Fetched"
                        : "Self-reported"}
                    </Badge>
                  </div>
                  <Metrics values={observation.metrics} />
                </article>
              ))}
          </section>
          <section className="space-y-2">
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
              );
              return (
                <details
                  key={id}
                  className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700"
                >
                  <summary className="cursor-pointer break-all text-sm font-medium">
                    {repoFullName}{" "}
                    <Badge>
                      {status === "empty" ? "Empty scan" : `${status} scan`}
                    </Badge>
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
                    {provenance?.files.length ? (
                      <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                        {provenance.files.map(
                          ({ path, signal, basis, blobSha }, index) => {
                            const href = githubFile(
                              repoFullName,
                              provenance.commitSha,
                              path,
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
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Deployment checks</h3>
            {!evidence.deploymentVerifications.length && (
              <p className={`text-sm ${muted}`}>
                No deployment checks recorded.
              </p>
            )}
            <ul className="space-y-2">
              {evidence.deploymentVerifications.map(
                ({ id, url, status, verifiedAt, httpStatus }) => (
                  <li
                    key={id}
                    className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-700"
                  >
                    <p className="break-all text-sm font-medium">{url}</p>
                    <p className={`text-xs ${muted}`}>
                      {status === "verified_reachability"
                        ? "Reachability verified"
                        : status === "observed_failure"
                          ? "Observed failure"
                          : "Check unavailable"}
                      {httpStatus != null && ` · HTTP ${httpStatus}`} ·{" "}
                      <time dateTime={verifiedAt}>
                        {reportDate(verifiedAt)}
                      </time>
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
