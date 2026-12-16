import { EmptyState } from "../../../../components/ui";
import Link from "next/link";
import {
  PIPELINE_STAGE_METADATA,
  PipelineStageSchema,
  type JobPosting,
  type PaginationMeta,
} from "@devrank/contracts";
import { Alert, Badge } from "../../../../components/ui";
import type { Entry } from "./data";
import { EntryEditor } from "./EntryEditor";
import { downloadUrl, workspaceUrl } from "./queries";
import {
  candidateName,
  linkStyle,
  muted,
  Pagination,
  Panel,
  reportDate,
} from "./ui";

export function PipelineView({
  job,
  items,
  meta,
  blind,
  candidate,
}: {
  job: JobPosting;
  items: Entry[];
  meta: PaginationMeta;
  blind: boolean;
  candidate?: string;
}) {
  const query = { tab: "pipeline", job: job.id, blindReview: blind };
  const entry = items.find(
    ({ candidateProfileId }) => candidate === candidateProfileId,
  );
  const returnUrl = workspaceUrl({ ...query, page: meta.page });
  return (
    <div className="space-y-4">
      {entry ? (
        <EntryEditor
          key={`${entry.id}-${entry.blindReview}`}
          job={job}
          initial={entry}
          returnUrl={returnUrl}
        />
      ) : (
        candidate && (
          <Alert variant="warning">
            This pipeline entry is unavailable.{" "}
            <Link className={linkStyle} prefetch={false} href={returnUrl}>
              Return to pipeline
            </Link>
          </Alert>
        )
      )}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="break-words text-lg">{job.title}</h2>
          <Badge>{blind ? "Blind review" : "Named review"}</Badge>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-canvas px-3 py-2 text-sm">
          <Link
            prefetch={false}
            className={linkStyle}
            href={workspaceUrl({ job: job.id })}
          >
            Job details
          </Link>
          {!job.blindReview && (
            <Link
              prefetch={false}
              className={linkStyle}
              href={workspaceUrl({ ...query, blindReview: !blind })}
            >
              {blind ? "Switch to named review" : "Switch to blind review"}
            </Link>
          )}
          {job.status === "open" && (
            <Link
              prefetch={false}
              className={linkStyle}
              href={workspaceUrl({ ...query, tab: "discovery" })}
            >
              Find candidates
            </Link>
          )}
          <a
            className={linkStyle}
            href={downloadUrl("pipeline", {
              jobId: job.id,
              blindReview: blind,
            })}
          >
            Export CSV <span className={muted}>(up to 500)</span>
          </a>
        </div>
        <p className={`text-xs ${muted}`}>
          {meta.total} consented {meta.total === 1 ? "entry" : "entries"}
          {job.status !== "open" && " · Read-only"}
        </p>
        {items.length ? (
          <div className="space-y-4">
            {PipelineStageSchema.options.map((stage) => {
              const entries = items.filter((item) => item.stage === stage);
              if (!entries.length) return null;
              return (
                <section
                  key={stage}
                  aria-label={PIPELINE_STAGE_METADATA[stage].label}
                  className="overflow-hidden rounded-lg border border-line"
                >
                  <h3 className="bg-surface-muted px-4 py-3 text-sm font-semibold">
                    {PIPELINE_STAGE_METADATA[stage].label}
                  </h3>
                  <ul className="divide-y divide-line">
                    {entries.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="break-words font-semibold">
                            {candidateName(item)}
                          </p>
                          <p className={`text-sm ${muted}`}>
                            Updated{" "}
                            <time dateTime={item.updatedAt}>
                              {reportDate(item.updatedAt)}
                            </time>
                            {item.recruiterRating !== null &&
                              ` · Rating ${item.recruiterRating}/5`}
                          </p>
                        </div>
                        <Link
                          className="action action-secondary"
                          prefetch={false}
                          href={workspaceUrl({
                            ...query,
                            page: meta.page,
                            candidate: item.candidateProfileId,
                          })}
                          aria-current={
                            item.id === entry?.id ? "location" : undefined
                          }
                          aria-label={`Open review for ${candidateName(item)}`}
                        >
                          Open review
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No visible pipeline entries"
            description={
              meta.total
                ? "No entries on this page."
                : "Shortlist candidates from job discovery."
            }
          />
        )}
        <Pagination meta={meta} query={query} />
      </Panel>
    </div>
  );
}
