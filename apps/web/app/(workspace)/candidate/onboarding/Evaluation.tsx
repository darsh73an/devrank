"use client";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { Tooltip } from "../../../../components/ui/Tooltip";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  PLATFORM_METADATA,
  type CollectionStatusResponse,
  type CollectionStatus,
  type PlatformAccount,
} from "@devrank/contracts";
import { Alert, Button } from "../../../../components/ui";
import { readEvaluation, startEvaluation } from "./actions";
import type { Operation } from "../../../../lib/use-operation";

const statusLabels = {
  pending: "Queued",
  collecting: "Collecting platform data",
  scanning: "Checking projects and repositories",
  scoring: "Calculating assessment",
  generating_feedback: "Preparing feedback",
  done: "Evaluation complete",
  failed: "Evaluation failed",
};

const failureDescriptions: Record<string, string> = {
  consent_required:
    "Data collection permission was withdrawn. Grant it before trying again.",
  target_role_required: "Select a target role before trying again.",
  upstream_retry:
    "A platform did not respond. Check your links before retrying. Some coding platforms also support manual stats.",
};

export function Evaluation({
  evaluation,
  onEvaluation,
  consent,
  operation,
  accounts,
  onManual,
  onConsent,
  onPlatforms,
  resultAction,
  showEvents = false,
  showCheckpoints = false,
}: {
  evaluation: CollectionStatusResponse;
  onEvaluation: (evaluation: CollectionStatusResponse) => void;
  consent: boolean;
  operation: Operation;
  accounts: PlatformAccount[];
  onManual: (account: PlatformAccount) => void;
  onConsent: () => void;
  onPlatforms?: () => void;
  resultAction?: ReactNode;
  showEvents?: boolean;
  showCheckpoints?: boolean;
}) {
  const {
    collectionStatus: status,
    latestRun,
    progressPercentage,
  } = evaluation;
  const active = !!latestRun && status !== "done" && status !== "failed";
  const [pollError, setPollError] = useState("");
  const [expired, setExpired] = useState(false);
  const [retryAt, setRetryAt] = useState<string>();

  async function refresh() {
    try {
      const result = await readEvaluation();
      if ("data" in result) {
        onEvaluation(result.data);
        setPollError("");
        setExpired(false);
      } else {
        setPollError(result.error);
        setExpired(result.status === 401);
      }
    } catch {
      setPollError("Status is temporarily unavailable. Try refreshing.");
    }
  }

  useEffect(() => {
    if (!active || expired) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await readEvaluation();
        if (cancelled) return;
        if ("data" in result) {
          onEvaluation(result.data);
          setPollError("");
        } else {
          setPollError(result.error);
          if (result.status === 401) {
            setExpired(true);
            return;
          }
        }
      } catch {
        if (cancelled) return;
        setPollError("Status is temporarily unavailable. Retrying…");
      }
      timer = setTimeout(poll, 4000);
    }
    timer = setTimeout(poll, 4000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, expired, onEvaluation]);

  useEffect(() => {
    if (!retryAt) return;
    const delay = Date.parse(retryAt) - Date.now();
    const timeout = setTimeout(
      () => setRetryAt(undefined),
      Math.max(0, Math.min(delay, 2147483647)),
    );
    return () => clearTimeout(timeout);
  }, [retryAt]);

  async function submit() {
    const result = await operation.execute(startEvaluation, (run) => {
      onEvaluation({
        candidateProfileId: run.candidateProfileId,
        collectionStatus: run.status,
        latestRun: run,
        progressPercentage: 0,
        logs: [],
        manualFallbackPlatforms: [],
      });
      setPollError("");
      return "Evaluation submitted.";
    });
    if (result && "error" in result) {
      setRetryAt(result.retryAt);
      if (result.status === 401) setExpired(true);
    }
    if (!result || "error" in result) await refresh();
  }

  const fallbackSaved = evaluation.manualFallbackPlatforms.every((platform) =>
    accounts.some(
      (account) => account.platform === platform && account.manualStats,
    ),
  );
  const disabledReason = !consent
    ? "Grant data collection permission before submitting."
    : expired
      ? "Sign in again before submitting."
      : retryAt
        ? "Wait until the retry time shown above."
        : undefined;
  const submitButton = (
    <Button
      type="button"
      loading={operation.busy}
      variant={status === "done" ? "secondary" : "primary"}
      disabled={Boolean(disabledReason)}
      className={disabledReason ? "pointer-events-none" : undefined}
      onClick={() => void submit()}
    >
      {status === "failed"
        ? "Retry evaluation"
        : status === "done"
          ? "Start a new evaluation"
          : "Submit evaluation"}
    </Button>
  );
  return (
    <div className="space-y-4">
      {!consent && !active && (
        <Alert variant="warning">
          <p>
            Grant data collection permission before submitting an evaluation.
          </p>
          <button
            type="button"
            onClick={onConsent}
            className="mt-1 font-medium underline"
          >
            Review data permissions
          </button>
        </Alert>
      )}
      {!latestRun && (
        <p className="text-sm text-foreground-muted">
          After submission, DevRank collects evidence and scores it in the
          background.
        </p>
      )}
      {latestRun && (
        <div className="space-y-3 rounded-lg border border-line bg-canvas p-3">
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            role="status"
          >
            <StatusBadge
              status={
                status === "failed"
                  ? "failed"
                  : status === "done"
                    ? "completed"
                    : status === "pending"
                      ? "pending"
                      : "processing"
              }
              label={statusLabels[status]}
            />
            {active && status !== "pending" && (
              <span className="text-sm tabular-nums">
                {Math.round(progressPercentage)}%
              </span>
            )}
          </div>
          {active && status !== "pending" && (
            <progress
              className="evaluation-progress block h-2 w-full"
              aria-label="Evaluation progress"
              value={progressPercentage}
              max={100}
            />
          )}
          {status === "pending" && (
            <p className="text-sm text-foreground-muted">
              Waiting for a worker to start.
            </p>
          )}
          {status === "failed" && (
            <Alert variant="error">
              {failureDescriptions[latestRun.errorMessage ?? ""] ??
                "The worker could not finish this evaluation. You can retry when the waiting period ends."}
              {onPlatforms && latestRun.errorMessage === "upstream_retry" && (
                <button
                  type="button"
                  className="ml-2 min-h-9 font-medium underline"
                  onClick={onPlatforms}
                >
                  Review linked accounts
                </button>
              )}
            </Alert>
          )}
        </div>
      )}
      {active && (
        <p className="text-sm text-foreground-muted">
          You can leave this page while the worker runs. Return to check the
          latest status.
        </p>
      )}
      {pollError && (
        <Alert variant="error">
          {pollError}
          {!expired && active && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="ml-2"
              onClick={() => void refresh()}
            >
              Retry status
            </Button>
          )}
          {expired && (
            <Link
              prefetch={false}
              href="/sign-in"
              className="ml-2 font-medium underline"
            >
              Sign in
            </Link>
          )}
        </Alert>
      )}
      {retryAt && (
        <p className="text-sm" role="status">
          Try again after{" "}
          <time dateTime={retryAt}>{new Date(retryAt).toLocaleString()}</time>.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "done" && resultAction}
        {!active &&
          (disabledReason ? (
            <Tooltip text={disabledReason}>
              <span
                className="inline-flex cursor-help"
                aria-label="Evaluation submission unavailable"
              >
                {submitButton}
              </span>
            </Tooltip>
          ) : (
            submitButton
          ))}
        {!active && (
          <Button type="button" variant="ghost" onClick={() => void refresh()}>
            Refresh status
          </Button>
        )}
      </div>
      {evaluation.manualFallbackPlatforms.length > 0 && (
        <Alert
          variant={fallbackSaved ? "info" : "warning"}
          title={
            fallbackSaved
              ? "Manual stats saved"
              : "Some platform data was unavailable"
          }
        >
          <p>
            This collection result stays unchanged. Saved self-reports apply to
            a future private evaluation.
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {evaluation.manualFallbackPlatforms.map((platform) => {
              const account = accounts.find(
                (item) => item.platform === platform,
              );
              const label = PLATFORM_METADATA[platform].displayName;
              return (
                <li key={platform}>
                  {account?.manualStats && (
                    <span className="mr-2">Saved for next evaluation</span>
                  )}
                  {account && platform !== "github" && platform !== "gitlab" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onManual(account)}
                    >
                      {account.manualStats ? "Edit" : "Add"} {label} stats
                    </Button>
                  ) : (
                    label
                  )}
                </li>
              );
            })}
          </ul>
        </Alert>
      )}
      {showCheckpoints && latestRun && (
        <details className="rounded-lg border border-line px-3 py-2">
          <summary className="cursor-pointer py-1 text-sm font-medium">
            Worker checkpoints
          </summary>
          <div className="mt-2">
            <EvaluationCheckpoints evaluation={evaluation} />
          </div>
        </details>
      )}
      {showEvents && evaluation.logs.length > 0 && (
        <details className="rounded-md border border-line px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">
            Collection activity
          </summary>
          <ol className="mt-2 space-y-1">
            {evaluation.logs.slice(-12).map((entry, index) => (
              <li
                key={`${entry.timestamp}-${index}`}
                className="text-foreground-muted"
              >
                <time
                  dateTime={entry.timestamp}
                  className="mr-2 text-xs tabular-nums"
                >
                  {entry.timestamp.slice(11, 16)} UTC
                </time>
                {entry.message}
                {entry.platform &&
                  ` ${PLATFORM_METADATA[entry.platform].displayName}`}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

const checkpoints = {
  collecting: "Platform data collection",
  scanning: "Repository and deployment analysis",
  scoring: "Score calculation",
  generating_feedback: "Advisory feedback",
  done: "Completion",
} as const;

export function EvaluationCheckpoints({
  evaluation,
}: {
  evaluation: CollectionStatusResponse;
}) {
  const status = evaluation.latestRun?.status;
  const reached = new Set<CollectionStatus>(
    evaluation.logs
      .filter(({ step, status }) => step === status)
      .map(({ status }) => status),
  );
  const stages = Object.entries(checkpoints) as [
    keyof typeof checkpoints,
    string,
  ][];
  const lastReached = stages.reduce(
    (last, [stage], index) => (reached.has(stage) ? index : last),
    -1,
  );
  return (
    <ol
      aria-label="Worker checkpoints"
      className="grid gap-1.5 sm:grid-cols-3 xl:grid-cols-5"
    >
      {stages.map(([stage, label], index) => {
        const current = status === stage && stage !== "done";
        const state = current
          ? "In progress"
          : status === "failed" && index === lastReached
            ? "Last reached"
            : reached.has(stage) || (status === "done" && stage === "done")
              ? "Reached"
              : status === "done" || status === "failed"
                ? "No checkpoint recorded"
                : "Awaiting checkpoint";
        return (
          <li
            key={stage}
            aria-current={current ? "step" : undefined}
            className={`rounded-md border bg-canvas px-2.5 py-2 text-xs ${current ? "border-accent" : "border-line"}`}
          >
            <span className="block font-medium">{label}</span>
            <span className="text-foreground-muted">{state}</span>
          </li>
        );
      })}
    </ol>
  );
}
