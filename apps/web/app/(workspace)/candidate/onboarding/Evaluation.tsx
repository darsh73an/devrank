"use client";

import { useEffect, useState } from "react";
import {
  PLATFORM_METADATA,
  type CollectionStatusResponse,
  type PlatformAccount,
} from "@devrank/contracts";
import { Alert, Badge, Button } from "../../../../components/ui";
import { readEvaluation, startEvaluation } from "./actions";
import type { Operation } from "./operation";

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
    "A platform did not respond. Check your links or add manual stats before retrying.",
};

export function Evaluation({
  evaluation,
  onEvaluation,
  consent,
  operation,
  accounts,
  onManual,
  onConsent,
}: {
  evaluation: CollectionStatusResponse;
  onEvaluation: (evaluation: CollectionStatusResponse) => void;
  consent: boolean;
  operation: Operation;
  accounts: PlatformAccount[];
  onManual: (account: PlatformAccount) => void;
  onConsent: () => void;
}) {
  const {
    collectionStatus: status,
    latestRun,
    progressPercentage,
  } = evaluation;
  const active = !!latestRun && status !== "done" && status !== "failed";
  const [pollError, setPollError] = useState("");
  const [retryAt, setRetryAt] = useState<string>();

  async function refresh() {
    try {
      const result = await readEvaluation();
      if ("data" in result) {
        onEvaluation(result.data);
        setPollError("");
      } else {
        setPollError(result.error);
      }
    } catch {
      setPollError("Status is temporarily unavailable. Try refreshing.");
    }
  }

  useEffect(() => {
    if (!active) return;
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
  }, [active, onEvaluation]);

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
    if (result && "error" in result) setRetryAt(result.retryAt);
    if (!result || "error" in result) await refresh();
  }

  return (
    <div className="space-y-4">
      {!consent && (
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
        <p className="text-sm text-slate-600 dark:text-slate-400">
          No evaluation submitted yet. You can close this page after submitting
          and return to check the result.
        </p>
      )}
      {latestRun && (
        <div className="space-y-3 rounded-md border border-slate-200 p-4 dark:border-slate-700">
          <div
            className="flex items-center justify-between gap-2"
            role="status"
          >
            <Badge
              variant={
                status === "failed"
                  ? "danger"
                  : status === "done"
                    ? "success"
                    : "info"
              }
            >
              {statusLabels[status]}
            </Badge>
            <span className="text-sm tabular-nums">
              {Math.round(progressPercentage)}%
            </span>
          </div>
          <progress
            className="block h-2 w-full accent-blue-600"
            aria-label="Evaluation progress"
            value={progressPercentage}
            max={100}
          />
          {status === "failed" && (
            <Alert variant="error">
              {failureDescriptions[latestRun.errorMessage ?? ""] ??
                "The worker could not finish this evaluation. You can retry when the waiting period ends."}
            </Alert>
          )}
        </div>
      )}
      {evaluation.manualFallbackPlatforms.length > 0 && (
        <Alert variant="warning" title="Some platform data was unavailable">
          <p>
            When available, add self-reported stats for a future evaluation.
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {evaluation.manualFallbackPlatforms.map((platform) => {
              const account = accounts.find(
                (item) => item.platform === platform,
              );
              const label = PLATFORM_METADATA[platform].displayName;
              return (
                <li key={platform}>
                  {account && platform !== "github" ? (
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
      {pollError && <Alert variant="error">{pollError}</Alert>}
      {retryAt && (
        <p className="text-sm" role="status">
          Try again after{" "}
          <time dateTime={retryAt}>{new Date(retryAt).toLocaleString()}</time>.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!active && (
          <Button
            type="button"
            loading={operation.busy}
            disabled={!consent || Boolean(retryAt)}
            onClick={() => void submit()}
          >
            {status === "failed"
              ? "Retry evaluation"
              : status === "done"
                ? "Start a new evaluation"
                : "Submit evaluation"}
          </Button>
        )}
        {!active && (
          <Button type="button" variant="ghost" onClick={() => void refresh()}>
            Refresh status
          </Button>
        )}
      </div>
    </div>
  );
}
