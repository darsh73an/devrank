"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  PIPELINE_STAGE_METADATA,
  RecruiterDecisionSchema,
  UpdateRecruiterPipelineSchema,
  type JobPosting,
  type PipelineStage,
} from "@devrank/contracts";
import { Alert, Badge, Button } from "../../../../components/ui";
import { useOperation } from "../../../../lib/use-operation";
import { decide, updateEntry } from "./actions";
import type { Entry } from "./data";
import { downloadUrl } from "./queries";
import {
  ActionMessage,
  candidateName,
  Field,
  input,
  linkStyle,
  muted,
  Panel,
  reportDate,
} from "./ui";

const decisionByStage: Partial<
  Record<PipelineStage, "interview" | "accept" | "reject">
> = { interview: "interview", hired: "accept", rejected: "reject" };
const decisionLabel = {
  interview: "Record interview decision",
  accept: "Record hiring decision",
  reject: "Record rejection",
} as const;
const decisionHistory = {
  interview: "Interview decision",
  accept: "Hiring decision",
  reject: "Rejection decision",
} as const;

export function EntryEditor({
  job,
  initial,
  returnUrl,
}: {
  job: JobPosting;
  initial: Entry;
  returnUrl: string;
}) {
  const router = useRouter();
  const [entry, setEntry] = useState(initial);
  const [available, setAvailable] = useState(true);
  const operation = useOperation();
  useEffect(() => setEntry(initial), [initial]);

  if (!available)
    return (
      <Alert variant="warning">
        {operation.message?.text ??
          "This pipeline entry is no longer available."}{" "}
        <Link prefetch={false} className={linkStyle} href={returnUrl}>
          Return to pipeline
        </Link>
      </Alert>
    );
  const named = !entry.blindReview;
  const editable = job.status === "open";
  const context = {
    blindReview: entry.blindReview,
    expectedStage: entry.stage,
    expectedUpdatedAt: entry.updatedAt,
  };

  async function mutate(
    action: () => ReturnType<typeof updateEntry>,
    message: string,
  ) {
    const result = await operation.execute(action, (saved) => {
      setEntry(saved);
      router.refresh();
      return message;
    });
    if (result && "error" in result) {
      if ([401, 403, 404].includes(result.status)) setAvailable(false);
      if (result.status === 409)
        operation.setMessage({
          error: true,
          text:
            result.error +
            " Your draft is still here. Copy it before reloading.",
        });
    }
  }

  function move(stage: PipelineStage) {
    const id = entry.candidateProfileId;
    const decision = decisionByStage[stage];
    if (decision) {
      const parsed = RecruiterDecisionSchema.safeParse({
        jobId: job.id,
        decision,
        ...context,
      });
      if (parsed.success)
        void mutate(() => decide(id, parsed.data), "Decision recorded.");
      return;
    }
    const parsed = UpdateRecruiterPipelineSchema.safeParse({
      stage,
      ...context,
    });
    if (parsed.success)
      void mutate(
        () => updateEntry(job.id, id, parsed.data),
        "Pipeline stage updated.",
      );
  }

  return (
    <Panel>
      {entry.roleChanged && (
        <Alert variant="warning">
          Target role changed. The original job stays in this pipeline. The
          candidate no longer matches this job’s role in discovery.
        </Alert>
      )}
      {entry.pinnedAssessment && (
        <p className={muted}>
          {entry.pinnedAssessment === "eligible"
            ? "The original shortlisted assessment is still eligible for sharing."
            : entry.pinnedAssessment === "withheld"
              ? "The original assessment is withheld under current sharing or evidence requirements."
              : "No assessment was attached at shortlist."}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="break-words text-lg">{candidateName(entry)}</h2>
          <div className="flex flex-wrap items-center gap-1">
            <Badge>{PIPELINE_STAGE_METADATA[entry.stage].label}</Badge>
            <Badge>{entry.blindReview ? "Blind review" : "Named review"}</Badge>
          </div>
        </div>
        <Link
          prefetch={false}
          className={`text-sm ${linkStyle}`}
          href={returnUrl}
        >
          Back to pipeline
        </Link>
      </div>
      <ActionMessage message={operation.message} />
      {named && editable && (
        <p className={`text-xs ${muted}`}>
          Resume access requires a current candidate grant.{" "}
          <a
            className={linkStyle}
            href={downloadUrl("resume", {
              jobId: job.id,
              candidate: entry.candidateProfileId,
              blindReview: false,
            })}
          >
            Request resume PDF
          </a>
        </p>
      )}
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="text-sm font-semibold">Stage and decisions</h3>
        {entry.availableStages.length ? (
          <div className="flex flex-wrap gap-2">
            {entry.availableStages.map((stage) => {
              const decision = decisionByStage[stage];
              return (
                <Button
                  key={stage}
                  size="sm"
                  type="button"
                  variant={stage === "rejected" ? "ghost" : "secondary"}
                  disabled={operation.busy}
                  onClick={() => move(stage)}
                >
                  {decision
                    ? decisionLabel[decision]
                    : `Move to ${PIPELINE_STAGE_METADATA[stage].label.toLowerCase()}`}
                </Button>
              );
            })}
          </div>
        ) : (
          <p className={`text-sm ${muted}`}>
            {editable
              ? "No stage changes are available."
              : "This pipeline is read-only."}
          </p>
        )}
        {editable &&
          (entry.stage === "screening" || entry.stage === "interview") &&
          entry.availableStages.length === 1 &&
          entry.availableStages[0] === "rejected" && (
            <p className={`text-xs ${muted}`}>
              Advancing requires named review and the candidate’s outreach
              consent.
            </p>
          )}
      </section>
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="text-sm font-semibold">Private review</h3>
        {!named && (
          <p className={`text-sm ${muted}`}>
            Names, private notes, interview feedback, and resumes are hidden in
            blind review.
          </p>
        )}
        {editable ? (
          <form
            key={entry.updatedAt}
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const rating = String(fields.get("recruiterRating") ?? "").trim();
              const parsed = UpdateRecruiterPipelineSchema.safeParse({
                ...context,
                recruiterRating: rating ? Number(rating) : null,
                ...(named && {
                  notes: String(fields.get("notes") ?? "").trim() || null,
                }),
                ...(entry.canEditInterviewFeedback && {
                  interviewFeedback:
                    String(fields.get("interviewFeedback") ?? "").trim() ||
                    null,
                }),
              });
              if (!parsed.success)
                return operation.setMessage({
                  error: true,
                  text: "Check the rating and feedback length.",
                });
              void mutate(
                () =>
                  updateEntry(job.id, entry.candidateProfileId, parsed.data),
                "Private review saved.",
              );
            }}
          >
            <Field name="Recruiter rating (1–5)">
              <input
                className={`${input} max-w-32`}
                name="recruiterRating"
                type="number"
                min={1}
                max={5}
                step={1}
                defaultValue={entry.recruiterRating ?? ""}
              />
            </Field>
            {named && (
              <Field name="Recruiter notes">
                <textarea
                  className={input}
                  name="notes"
                  maxLength={2000}
                  rows={3}
                  defaultValue={entry.notes ?? ""}
                />
              </Field>
            )}
            {entry.canEditInterviewFeedback && (
              <Field name="Interview feedback">
                <textarea
                  className={input}
                  name="interviewFeedback"
                  maxLength={2000}
                  rows={3}
                  defaultValue={entry.interviewFeedback ?? ""}
                />
              </Field>
            )}
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              loading={operation.busy}
            >
              Save private review
            </Button>
          </form>
        ) : (
          <dl className="space-y-1 text-sm">
            <dt className={muted}>Recruiter rating</dt>
            <dd>{entry.recruiterRating ?? "—"}</dd>
            {named && (
              <>
                <dt className={muted}>Recruiter notes</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {entry.notes ?? "—"}
                </dd>
                <dt className={muted}>Interview feedback</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {entry.interviewFeedback ?? "—"}
                </dd>
              </>
            )}
          </dl>
        )}
      </section>
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="text-sm font-semibold">Stage audit history</h3>
        {entry.history.length ? (
          <ol className="divide-y divide-line">
            {entry.history.map(({ from, to, at, decision }, index) => (
              <li
                key={`${at}-${index}`}
                className="flex flex-wrap justify-between gap-1 py-1.5 text-sm"
              >
                <span>
                  {from ? `${PIPELINE_STAGE_METADATA[from].label} → ` : ""}
                  {PIPELINE_STAGE_METADATA[to].label}
                  {decision && (
                    <span className={`ml-2 text-xs ${muted}`}>
                      {decisionHistory[decision]}
                    </span>
                  )}
                </span>
                <time className={`text-xs ${muted}`} dateTime={at}>
                  {reportDate(at)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className={`text-sm ${muted}`}>No stage changes recorded.</p>
        )}
      </section>
    </Panel>
  );
}
