import Link from "next/link";
import {
  PIPELINE_STAGE_METADATA,
  type JobPosting,
  type PaginationMeta,
} from "@devrank/contracts";
import { Alert, Badge } from "../../../../components/ui";
import type { Entry } from "./data";
import { EntryEditor } from "./EntryEditor";
import { downloadUrl, workspaceUrl } from "./queries";
import {
  candidateName,
  cell,
  linkStyle,
  muted,
  Pagination,
  Panel,
  reportDate,
  Table,
  tableHeader,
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
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="break-words text-lg">Pipeline · {job.title}</h2>
          <Badge>{blind ? "Blind review" : "Named review"}</Badge>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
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
          <Table label="Interview pipeline">
            <thead className="bg-slate-50 dark:bg-slate-800">
              <tr>
                {["Candidate", "Stage", "Rating", "Updated"].map((label) => (
                  <th className={tableHeader} key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className={
                    item.id === entry?.id
                      ? "bg-blue-50 dark:bg-blue-950/40"
                      : ""
                  }
                >
                  <th className={`${cell} min-w-32 text-left`} scope="row">
                    <Link
                      className={`break-words ${linkStyle}`}
                      prefetch={false}
                      href={workspaceUrl({
                        ...query,
                        page: meta.page,
                        candidate: item.candidateProfileId,
                      })}
                    >
                      {candidateName(item)}
                    </Link>
                  </th>
                  <td className={cell}>
                    <Badge
                      variant={item.stage === "hired" ? "success" : "default"}
                    >
                      {PIPELINE_STAGE_METADATA[item.stage].label}
                    </Badge>
                  </td>
                  <td className={cell}>{item.recruiterRating ?? "—"}</td>
                  <td className={`${cell} min-w-32`}>
                    <time dateTime={item.updatedAt}>
                      {reportDate(item.updatedAt)}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className={`text-sm ${muted}`}>
            {meta.total
              ? "No entries on this page."
              : "No visible pipeline entries. Shortlist candidates from job discovery."}
          </p>
        )}
        <Pagination meta={meta} query={query} />
      </Panel>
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
    </div>
  );
}
