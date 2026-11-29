"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CollectionStatusResponse,
  PlatformAccount,
} from "@devrank/contracts";
import { Alert, Card, CardContent } from "../../../../components/ui";
import { Evaluation } from "../onboarding/Evaluation";
import { useOperation } from "../../../../lib/use-operation";
import { ManualStatsDialog } from "../onboarding/PlatformSteps";
import { linkStyle, reportDate } from "./score-format";

export function DashboardEvaluation({
  initial,
  accounts: initialAccounts,
  consent,
}: {
  initial: CollectionStatusResponse;
  accounts: PlatformAccount[];
  consent: boolean;
}) {
  const router = useRouter();
  const [evaluation, setEvaluation] = useState(initial);
  const [accounts, setAccounts] = useState(initialAccounts);
  const [manual, setManual] = useState<PlatformAccount>();
  const [lastCompleted, setLastCompleted] = useState(
    initial.latestRun?.status === "done" ? initial.latestRun.id : null,
  );
  const operation = useOperation();
  const onEvaluation = useCallback(
    (next: CollectionStatusResponse) => {
      setEvaluation(next);
      if (
        next.latestRun?.status === "done" &&
        next.latestRun.id !== lastCompleted
      ) {
        setLastCompleted(next.latestRun.id);
        router.refresh();
      }
    },
    [lastCompleted, router],
  );

  return (
    <Card as="section">
      <CardContent className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Evaluation activity</h2>
          {evaluation.latestRun && (
            <time
              className="text-xs text-slate-600 dark:text-slate-400"
              dateTime={evaluation.latestRun.createdAt}
            >
              {reportDate(evaluation.latestRun.createdAt)}
            </time>
          )}
        </div>
        {operation.message &&
          (operation.message.error ? (
            <Alert variant="error">{operation.message.text}</Alert>
          ) : (
            <p
              role="status"
              className="text-sm text-green-700 dark:text-green-400"
            >
              {operation.message.text}
            </p>
          ))}
        <Evaluation
          evaluation={evaluation}
          onEvaluation={onEvaluation}
          consent={consent}
          operation={operation}
          accounts={accounts}
          onManual={setManual}
          showEvents
          onConsent={() => router.push("/candidate/onboarding?step=consent")}
        />
        {evaluation.manualFallbackPlatforms.length > 0 && (
          <a
            href="/candidate/onboarding?step=platforms"
            className={`text-sm ${linkStyle}`}
          >
            Review linked accounts
          </a>
        )}
      </CardContent>
      {manual && (
        <ManualStatsDialog
          account={manual}
          onClose={() => setManual(undefined)}
          onSave={(updated) => {
            setAccounts((list) =>
              list.map((account) =>
                account.id === updated.id ? updated : account,
              ),
            );
            operation.setMessage({
              error: false,
              text: "Self-reported stats saved for a future evaluation.",
            });
          }}
        />
      )}
    </Card>
  );
}
