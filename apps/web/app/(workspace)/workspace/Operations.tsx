import Link from "next/link";
import {
  AdminOperationalMetricsSchema,
  ApiSuccessResponseSchema,
  CollectionDeadLetterSchema,
  PaginationMetaSchema,
  PaginationQuerySchema,
} from "@devrank/contracts";
import { Alert, EmptyState } from "../../../components/ui";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { SectionHeader } from "../../../components/ui/PageLayout";
import { ApiClientError, requestApi } from "../../../lib/api";
import { RetryJob } from "./RetryJob";

const metricsResponse = ApiSuccessResponseSchema(AdminOperationalMetricsSchema);
const deadLettersResponse = ApiSuccessResponseSchema(
  CollectionDeadLetterSchema.array(),
)
  .extend({ meta: PaginationMetaSchema })
  .transform(({ data, meta }) => ({ data: { entries: data, meta } }));

function unavailable(error: unknown) {
  if (!(error instanceof ApiClientError)) throw error;
  return null;
}

export async function Operations({
  token,
  requestedPage,
}: {
  token: string;
  requestedPage?: string;
}) {
  const page =
    PaginationQuerySchema.shape.page.safeParse(requestedPage).data ?? 1;
  const href = (target: number) => `/workspace?queuePage=${target}#operations`;
  const [metrics, deadLetters] = await Promise.all([
    requestApi("/api/v1/admin/metrics", token, metricsResponse).catch(
      unavailable,
    ),
    requestApi(
      `/api/v1/admin/dlq?page=${page}&limit=10`,
      token,
      deadLettersResponse,
    ).catch(unavailable),
  ]);
  const number = new Intl.NumberFormat();
  return (
    <section
      id="operations"
      aria-labelledby="operations-title"
      className="ui-card space-y-4 p-4 sm:p-5"
    >
      <SectionHeader id="operations-title">Evaluation operations</SectionHeader>
      {metrics ? (
        <>
          <p className="text-sm text-foreground-muted">
            {new Date(metrics.window.from).toLocaleDateString()} –{" "}
            {new Date(metrics.window.to).toLocaleDateString()}
            {metrics.window.truncated &&
              ` · Counts limited to ${number.format(metrics.window.runLimit)} runs`}
          </p>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Collection runs", metrics.collectionRuns.total],
              ["Completed", metrics.collectionRuns.byStatus.done],
              ["Failed", metrics.collectionRuns.byStatus.failed],
              ["Dead-lettered", metrics.collectionRuns.deadLettered],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-surface-muted p-3">
                <dt className="text-sm text-foreground-muted">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {number.format(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <Alert variant="warning">
          Collection metrics are unavailable.{" "}
          <a href={href(page)} className="underline">
            Retry loading
          </a>
        </Alert>
      )}
      <div className="space-y-2 border-t border-line pt-4">
        <h3 className="font-semibold">Dead-letter queue</h3>
        <p className="text-sm text-foreground-muted">
          Review failed runs that reached the queue. Retry submits a new attempt
          through the existing evaluation worker.
        </p>
        {!deadLetters ? (
          <Alert variant="error">
            The dead-letter queue could not be loaded.{" "}
            <a href={href(page)} className="underline">
              Retry loading
            </a>
          </Alert>
        ) : deadLetters.entries.length === 0 ? (
          <EmptyState
            title={page > 1 ? "No jobs on this page" : "No dead-lettered jobs"}
          />
        ) : (
          <ul className="divide-y divide-line">
            {deadLetters.entries.map((entry) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={entry.jobId}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium capitalize">
                      {entry.failure.code.replaceAll("_", " ")}
                    </span>
                    <StatusBadge status={entry.status} label="Failed" />
                  </div>
                  <p className="break-all text-xs text-foreground-muted">
                    Run {entry.collectionRunId} ·{" "}
                    <time dateTime={entry.completedAt ?? entry.createdAt}>
                      {new Date(
                        entry.completedAt ?? entry.createdAt,
                      ).toLocaleString()}
                    </time>
                  </p>
                </div>
                <RetryJob
                  key={entry.jobId}
                  id={entry.jobId}
                  run={entry.collectionRunId}
                />
              </li>
            ))}
          </ul>
        )}
        {deadLetters && (page > 1 || page < deadLetters.meta.totalPages) && (
          <nav
            aria-label="Dead-letter queue pagination"
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            {page > 1 && (
              <Link className="action action-secondary" href={href(page - 1)}>
                Previous
              </Link>
            )}
            <span>
              Page {page} of {Math.max(1, deadLetters.meta.totalPages)}
            </span>
            {page < deadLetters.meta.totalPages && (
              <Link className="action action-secondary" href={href(page + 1)}>
                Next
              </Link>
            )}
          </nav>
        )}
      </div>
    </section>
  );
}
