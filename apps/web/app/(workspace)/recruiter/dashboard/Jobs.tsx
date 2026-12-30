"use client";
import { detectableSkills, normalizeSkill } from "@devrank/contracts";
import { useFormChanges } from "../../../../lib/unsaved";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";

import { EmptyState } from "../../../../components/ui";

import Link from "../../../../components/nav/GuardedLink";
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
import { Alert, Badge, Button } from "../../../../components/ui";
import { useOperation } from "../../../../lib/use-operation";
import { closeJob, saveJob } from "./actions";
import { type Query, workspacePath, workspaceUrl } from "./queries";
import {
  ActionMessage,
  Field,
  input,
  linkStyle,
  muted,
  Pagination,
  Panel,
  roleLabel,
  reportDate,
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

export function JobEditor({
  job: initial,
  returnUrl = workspacePath,
}: {
  job?: JobPosting;
  returnUrl?: string;
}) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [skills, setSkills] = useState(
    initial?.requiredSkills.join(", ") ?? "",
  );
  const selected = skills.split(",").map(normalizeSkill).filter(Boolean);
  const manual = selected.filter((label) => !detectableSkills.includes(label));
  const [fieldError, setFieldError] = useState<{
    name: string;
    text: string;
  }>();
  const changes = useFormChanges();
  const operation = useOperation();
  const back = (
    <Link href={returnUrl} prefetch={false} className="action action-secondary">
      Back to listings
    </Link>
  );
  if (job?.status === "closed")
    return (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">{job.title}</h2>
          {back}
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
        {back}
      </div>
      <ActionMessage message={operation.message} />
      <form
        ref={changes.ref}
        key={job?.id ?? "new"}
        className="space-y-6"
        onChange={() => fieldError && setFieldError(undefined)}
        onSubmit={(event) => {
          event.preventDefault();
          setFieldError(undefined);
          const parsed = jobInput(new FormData(event.currentTarget));
          if (!parsed.success) {
            const issue = parsed.error.issues[0];
            const name = String(issue.path[0]);
            setFieldError({ name, text: issue.message });
            const field = event.currentTarget.elements.namedItem(name);
            if (field instanceof HTMLElement) field.focus();
            return;
          }
          const markSubmittedSaved = changes.capture();
          void operation.execute(
            () => saveJob(job?.id ?? null, parsed.data),
            (saved) => {
              markSubmittedSaved();
              setJob(saved);
              router.refresh();
              return job ? "Job changes saved." : "Job created.";
            },
          );
        }}
      >
        <fieldset className="space-y-4">
          <legend className="mb-3 font-semibold">Listing details</legend>
          <Field name="Title (required)">
            <input
              name="title"
              aria-invalid={fieldError?.name === "title" || undefined}
              aria-describedby={
                fieldError?.name === "title" ? "job-field-error" : undefined
              }
              className={input}
              maxLength={160}
              defaultValue={job?.title}
              required
            />
            {fieldError?.name === "title" && (
              <span id="job-field-error" className="text-negative" role="alert">
                {fieldError.text}
              </span>
            )}
          </Field>
          <Field name="Description (required)">
            <textarea
              name="description"
              aria-invalid={fieldError?.name === "description" || undefined}
              aria-describedby={
                fieldError?.name === "description"
                  ? "job-field-error"
                  : undefined
              }
              className={input}
              rows={3}
              maxLength={5000}
              defaultValue={job?.description}
              required
            />
            {fieldError?.name === "description" && (
              <span id="job-field-error" className="text-negative" role="alert">
                {fieldError.text}
              </span>
            )}
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field name="Target role (required)">
              <select
                name="targetRole"
                aria-invalid={fieldError?.name === "targetRole" || undefined}
                aria-describedby={
                  fieldError?.name === "targetRole"
                    ? "job-field-error"
                    : undefined
                }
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
              {fieldError?.name === "targetRole" && (
                <span
                  id="job-field-error"
                  className="text-negative"
                  role="alert"
                >
                  {fieldError.text}
                </span>
              )}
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
          </div>
        </fieldset>
        <fieldset className="space-y-4 border-t border-line pt-3">
          <legend className="pr-3 font-semibold">Review criteria</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="Minimum score">
              <input
                name="minScore"
                aria-invalid={fieldError?.name === "minScore" || undefined}
                aria-describedby={
                  fieldError?.name === "minScore"
                    ? "job-field-error"
                    : undefined
                }
                className={input}
                type="number"
                min={0}
                max={100}
                step="any"
                defaultValue={job?.minScore ?? ""}
              />
              {fieldError?.name === "minScore" && (
                <span
                  id="job-field-error"
                  className="text-negative"
                  role="alert"
                >
                  {fieldError.text}
                </span>
              )}
            </Field>
            <Field name="Required skills, comma-separated">
              <input
                name="requiredSkills"
                aria-invalid={
                  fieldError?.name === "requiredSkills" || undefined
                }
                aria-describedby={
                  fieldError?.name === "requiredSkills"
                    ? "job-field-error"
                    : undefined
                }
                className={input}
                maxLength={1220}
                value={skills}
                onChange={(event) => setSkills(event.target.value)}
              />
              {fieldError?.name === "requiredSkills" && (
                <span
                  id="job-field-error"
                  className="text-negative"
                  role="alert"
                >
                  {fieldError.text}
                </span>
              )}
            </Field>
          </div>
          <details className="text-sm">
            <summary>Suggest skills from repository signals</summary>
            <div className="flex flex-wrap gap-2 py-2">
              {detectableSkills.map((label) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  disabled={selected.includes(label) || selected.length >= 20}
                  onClick={() => setSkills([...selected, label].join(", "))}
                >
                  {label}
                </Button>
              ))}
            </div>
          </details>
          <p className="text-sm break-words">
            Skills require human review.{" "}
            {manual.length > 0 &&
              "No automatic detection for " + manual.join(", ") + ". "}
            Experience and readiness guide discovery and may be overridden. Role
            and minimum published score are required for new shortlists.
          </p>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium">
              Accepted readiness · experimental
            </legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {CandidateReadinessSchema.options.map((readiness) => (
                <label
                  key={readiness}
                  className="flex items-center gap-1.5 text-sm"
                >
                  <input
                    className="accent-accent"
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
                className="accent-accent"
                name="isRemote"
                type="checkbox"
                defaultChecked={job?.isRemote}
              />
              Remote
            </label>
            <label className="flex items-center gap-1.5 text-sm">
              <input
                className="accent-accent"
                name="blindReview"
                type="checkbox"
                defaultChecked={job?.blindReview ?? true}
              />
              Require blind review
            </label>
          </div>
        </fieldset>
        {fieldError &&
          ![
            "title",
            "description",
            "targetRole",
            "minScore",
            "requiredSkills",
          ].includes(fieldError.name) && (
            <Alert variant="error">{fieldError.text}</Alert>
          )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <Button type="submit" size="sm" loading={operation.busy}>
            {job ? "Save changes" : "Create job"}
          </Button>
          <Link
            href={returnUrl}
            prefetch={false}
            className="action action-secondary"
          >
            Cancel
          </Link>
          {job && (
            <ConfirmAction
              type="button"
              size="sm"
              variant="ghost"
              disabled={operation.busy}
              title="Close listing?"
              confirmLabel="Confirm close"
              consequence="Closing ends pipeline updates and discards any unsaved listing edits. You can still view pipeline history."
              run={() =>
                operation.execute(
                  () => closeJob(job.id),
                  (saved) => {
                    setJob(saved);
                    router.refresh();
                    return "Job closed.";
                  },
                )
              }
            >
              Close listing
            </ConfirmAction>
          )}
        </div>
      </form>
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
  creating,
}: {
  items: JobPosting[];
  meta: PaginationMeta;
  query: Query;
  job?: JobPosting;
  creating?: boolean;
}) {
  const listQuery = { ...query, job: undefined, page: meta.page };
  const returnUrl = workspaceUrl(listQuery);
  if (job || creating) {
    return (
      <div className="max-w-3xl">
        {job && job.status !== "closed" && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4">
            <div className="mr-auto min-w-0">
              <h2 className="break-words font-semibold">{job.title}</h2>
              <p className={`text-sm ${muted}`}>
                {roleLabel(job.targetRole)} · Updated{" "}
                {reportDate(job.updatedAt)}
              </p>
            </div>
            <JobLinks job={job} />
          </div>
        )}
        <JobEditor key={job?.id ?? "new"} job={job} returnUrl={returnUrl} />
      </div>
    );
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-heading">
          {meta.total} {meta.total === 1 ? "listing" : "listings"}
        </h2>
        <Link
          href={workspaceUrl({ ...listQuery, new: "1" })}
          className="action action-primary"
        >
          New job
        </Link>
      </div>
      <form
        action={workspacePath}
        className="grid items-end gap-3 border-b border-line pb-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto]"
      >
        <Field name="Search jobs">
          <input
            className={input}
            name="search"
            placeholder="Search by title"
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
        <Button type="submit" variant="secondary">
          Filter jobs
        </Button>
      </form>
      {items.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {items.map((listing) => (
            <li
              key={listing.id}
              className="flex min-w-0 flex-col justify-between gap-5 rounded-xl border border-line bg-canvas p-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={workspaceUrl({ ...listQuery, job: listing.id })}
                    prefetch={false}
                    className={`break-words font-semibold ${linkStyle}`}
                  >
                    {listing.title}
                  </Link>
                  <Badge
                    variant={listing.status === "open" ? "success" : "default"}
                    className="capitalize"
                  >
                    {listing.status}
                  </Badge>
                </div>
                <p className={`break-words text-sm ${muted}`}>
                  {roleLabel(listing.targetRole)} ·{" "}
                  {listing.blindReview ? "Blind review" : "Named review"} ·
                  Updated{" "}
                  <time dateTime={listing.updatedAt}>
                    {reportDate(listing.updatedAt)}
                  </time>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <JobLinks job={listing} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No job listings"
          description={
            query.search || query.status
              ? "Change the search or status filters to find more listings."
              : "Create a listing to review candidates and manage its pipeline."
          }
        />
      )}
      <Pagination meta={meta} query={query} />
    </Panel>
  );
}

function JobLinks({ job }: { job: JobPosting }) {
  return (
    <>
      {job.status === "open" && (
        <Link
          className="action action-secondary"
          prefetch={false}
          href={workspaceUrl({ tab: "discovery", job: job.id })}
        >
          Discover
        </Link>
      )}
      <Link
        className="action action-secondary"
        prefetch={false}
        href={workspaceUrl({ tab: "pipeline", job: job.id })}
      >
        {job.status === "closed" ? "Pipeline history" : "Pipeline"}
      </Link>
    </>
  );
}
