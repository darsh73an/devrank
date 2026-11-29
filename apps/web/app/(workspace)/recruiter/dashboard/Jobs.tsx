"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CandidateReadinessSchema,
  CreateJobPostingSchema,
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  EXPERIENCE_LEVEL_METADATA,
  ExperienceLevelSchema,
  JobStatusSchema,
  type JobPosting,
  type PaginationMeta,
} from "@devrank/contracts";
import { Badge, Button } from "../../../../components/ui";
import { useOperation } from "../../../../lib/use-operation";
import { closeJob, saveJob } from "./actions";
import { type Query, workspacePath, workspaceUrl } from "./queries";
import {
  ActionMessage,
  cell,
  Field,
  input,
  linkStyle,
  muted,
  Pagination,
  Panel,
  roleLabel,
  Table,
  tableHeader,
} from "./ui";

export function jobInput(form: FormData) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const floor = field("minScore");
  return CreateJobPostingSchema.safeParse({
    title: field("title"),
    description: field("description"),
    targetRole: field("targetRole"),
    experienceLevel: field("experienceLevel") || null,
    location: field("location") || null,
    isRemote: form.has("isRemote"),
    blindReview: form.has("blindReview"),
    status: field("status"),
    minScore: floor ? Number(floor) : null,
    requiredSkills: [
      ...new Set(
        field("requiredSkills")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ],
    acceptedReadiness: form.getAll("acceptedReadiness"),
  });
}

export function JobEditor({ job: initial }: { job?: JobPosting }) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [confirmClose, setConfirmClose] = useState(false);
  const operation = useOperation();

  const newJob = initial ? (
    <Link
      href={workspacePath}
      prefetch={false}
      className={`text-sm ${linkStyle}`}
    >
      New job
    </Link>
  ) : (
    <Button
      size="sm"
      type="button"
      variant="ghost"
      disabled={operation.busy}
      onClick={() => {
        setJob(undefined);
        setConfirmClose(false);
        operation.setMessage(undefined);
      }}
    >
      New job
    </Button>
  );
  if (job?.status === "closed")
    return (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">{job.title}</h2>
          {newJob}
        </div>
        <ActionMessage message={operation.message} />
        <p className={`text-sm ${muted}`}>
          Closed · {roleLabel(job.targetRole)}
        </p>
        <p className="whitespace-pre-wrap break-words text-sm">
          {job.description}
        </p>
        <Link
          prefetch={false}
          href={workspaceUrl({ tab: "pipeline", job: job.id })}
          className={`text-sm ${linkStyle}`}
        >
          View pipeline history
        </Link>
      </Panel>
    );

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg">{job ? "Edit job" : "Create job"}</h2>
        {job && newJob}
      </div>
      <ActionMessage message={operation.message} />
      <form
        key={job?.id ?? "new"}
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = jobInput(new FormData(event.currentTarget));
          if (!parsed.success) {
            const issue = parsed.error.issues[0];
            const labels: Record<string, string> = {
              title: "Title",
              description: "Description",
              requiredSkills: "Required skills",
              targetRole: "Target role",
              minScore: "Minimum score",
            };
            operation.setMessage({
              error: true,
              text: `${labels[String(issue.path[0])] ?? "Job details"}: ${issue.message}`,
            });
            return;
          }
          void operation.execute(
            () => saveJob(job?.id ?? null, parsed.data),
            (saved) => {
              setJob(saved);
              router.refresh();
              return job ? "Job changes saved." : "Job created.";
            },
          );
        }}
      >
        <Field name="Title">
          <input
            name="title"
            className={input}
            maxLength={160}
            defaultValue={job?.title}
            required
          />
        </Field>
        <Field name="Description">
          <textarea
            name="description"
            className={input}
            rows={3}
            maxLength={5000}
            defaultValue={job?.description}
            required
          />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field name="Target role">
            <select
              name="targetRole"
              className={input}
              defaultValue={job?.targetRole ?? ""}
              required
            >
              <option value="">Select a role</option>
              {DeveloperRoleSchema.options.map((role) => (
                <option key={role} value={role}>
                  {DEVELOPER_ROLE_METADATA[role].label}
                </option>
              ))}
            </select>
          </Field>
          <Field name="Experience">
            <select
              name="experienceLevel"
              className={input}
              defaultValue={job?.experienceLevel ?? ""}
            >
              <option value="">Any level</option>
              {ExperienceLevelSchema.options.map((level) => (
                <option key={level} value={level}>
                  {EXPERIENCE_LEVEL_METADATA[level].label}
                </option>
              ))}
            </select>
          </Field>
          <Field name="Location">
            <input
              name="location"
              className={input}
              maxLength={120}
              defaultValue={job?.location ?? ""}
            />
          </Field>
          <Field name="Minimum score">
            <input
              name="minScore"
              className={input}
              type="number"
              min={0}
              max={100}
              step="any"
              defaultValue={job?.minScore ?? ""}
            />
          </Field>
          <Field name="Listing status">
            <select
              name="status"
              className={input}
              defaultValue={job?.status ?? "draft"}
            >
              <option value="draft">Draft</option>
              <option value="open">Open</option>
            </select>
          </Field>
          <Field name="Required skills, comma-separated">
            <input
              name="requiredSkills"
              className={input}
              maxLength={1220}
              defaultValue={job?.requiredSkills.join(", ")}
            />
          </Field>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium">Accepted readiness</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {CandidateReadinessSchema.options.map((readiness) => (
              <label
                key={readiness}
                className="flex items-center gap-1.5 text-sm"
              >
                <input
                  className="accent-blue-600"
                  type="checkbox"
                  name="acceptedReadiness"
                  value={readiness}
                  defaultChecked={job?.acceptedReadiness.includes(readiness)}
                />
                {readiness}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            <input
              className="accent-blue-600"
              name="isRemote"
              type="checkbox"
              defaultChecked={job?.isRemote}
            />
            Remote
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              className="accent-blue-600"
              name="blindReview"
              type="checkbox"
              defaultChecked={job?.blindReview ?? true}
            />
            Require blind review
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" loading={operation.busy}>
            {job ? "Save changes" : "Create job"}
          </Button>
          {job && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={operation.busy}
              onClick={() => setConfirmClose(true)}
            >
              Close listing
            </Button>
          )}
        </div>
      </form>
      {confirmClose && job && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 p-2 text-sm dark:border-slate-700">
          <span>Close this listing and end pipeline updates?</span>
          <Button
            type="button"
            size="sm"
            variant="danger"
            loading={operation.busy}
            onClick={() =>
              void operation.execute(
                () => closeJob(job.id),
                (saved) => {
                  setJob(saved);
                  setConfirmClose(false);
                  router.refresh();
                  return "Job closed.";
                },
              )
            }
          >
            Confirm close
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setConfirmClose(false)}
          >
            Cancel
          </Button>
        </div>
      )}
      {job?.id && !initial && (
        <Link
          className={`text-sm ${linkStyle}`}
          prefetch={false}
          href={workspaceUrl({ job: job.id })}
        >
          Open {job.title}
        </Link>
      )}
    </Panel>
  );
}

export function JobsView({
  items,
  meta,
  query,
  job,
}: {
  items: JobPosting[];
  meta: PaginationMeta;
  query: Query;
  job?: JobPosting;
}) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">Job listings</h2>
          <span className={`text-xs ${muted}`}>
            {meta.total} {meta.total === 1 ? "listing" : "listings"}
          </span>
        </div>
        <form
          action={workspacePath}
          className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)_auto]"
        >
          <Field name="Search jobs">
            <input
              className={input}
              name="search"
              maxLength={120}
              defaultValue={String(query.search ?? "")}
            />
          </Field>
          <Field name="Status">
            <select
              className={input}
              name="status"
              defaultValue={String(query.status ?? "")}
            >
              <option value="">Any status</option>
              {JobStatusSchema.options.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
          <Button size="sm" type="submit" variant="secondary">
            Filter jobs
          </Button>
        </form>
        {items.length ? (
          <Table label="Owned jobs">
            <thead className="bg-slate-50 dark:bg-slate-800">
              <tr>
                {["Listing", "Status", "Review", "Workflow"].map((item) => (
                  <th key={item} scope="col" className={tableHeader}>
                    {item}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              {items.map((listing) => (
                <tr
                  key={listing.id}
                  className={
                    job?.id === listing.id
                      ? "bg-blue-50 dark:bg-blue-950/40"
                      : ""
                  }
                >
                  <th scope="row" className={`${cell} min-w-32 text-left`}>
                    <Link
                      href={workspaceUrl({
                        ...query,
                        page: meta.page,
                        job: listing.id,
                      })}
                      prefetch={false}
                      className={`break-words ${linkStyle}`}
                    >
                      {listing.title}
                    </Link>
                    <div className={`text-xs font-normal ${muted}`}>
                      {roleLabel(listing.targetRole)}
                    </div>
                  </th>
                  <td className={cell}>
                    <Badge
                      variant={
                        listing.status === "open" ? "success" : "default"
                      }
                    >
                      {listing.status}
                    </Badge>
                  </td>
                  <td className={cell}>
                    {listing.blindReview ? "Blind" : "Named"}
                  </td>
                  <td className={cell}>
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      {listing.status === "open" && (
                        <Link
                          className={linkStyle}
                          prefetch={false}
                          href={workspaceUrl({
                            tab: "discovery",
                            job: listing.id,
                          })}
                        >
                          Discover
                        </Link>
                      )}
                      <Link
                        className={linkStyle}
                        prefetch={false}
                        href={workspaceUrl({
                          tab: "pipeline",
                          job: listing.id,
                        })}
                      >
                        Pipeline
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className={`text-sm ${muted}`}>
            {meta.total
              ? "No listings on this page."
              : "No listings match. Create a job or change the filters."}
          </p>
        )}
        <Pagination meta={meta} query={query} />
      </Panel>
      <JobEditor key={job?.id ?? "new"} job={job} />
    </div>
  );
}
