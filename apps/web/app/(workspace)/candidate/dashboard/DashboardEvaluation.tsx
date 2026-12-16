"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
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
  collapseCompleted = false,
}: {
  initial: CollectionStatusResponse;
  accounts: PlatformAccount[];
  consent: boolean;
  collapseCompleted?: boolean;
}) {
  const router = useRouter();
  const [evaluation, setEvaluation] = useState(initial);
  const [accounts, setAccounts] = useState(initialAccounts);
  const [manual, setManual] = useState<PlatformAccount>();
  const lastTerminal = useRef(
    initial.latestRun?.status === "done" ||
      initial.latestRun?.status === "failed"
      ? initial.latestRun.id
      : null,
  );
  const operation = useOperation();
  const onEvaluation = useCallback(
    (next: CollectionStatusResponse) => {
      setEvaluation(next);
      if (
        (next.latestRun?.status === "done" ||
          next.latestRun?.status === "failed") &&
        next.latestRun.id !== lastTerminal.current
      ) {
        lastTerminal.current = next.latestRun.id;
        router.refresh();
      }
    },
    [router],
  );

  const run = evaluation.latestRun;
  const completed = collapseCompleted && run?.status === "done";
  const statusDate = run?.completedAt ?? run?.startedAt ?? run?.createdAt;
  const content = (
    <div className="space-y-3">
      {operation.message &&
        (operation.message.error ? (
          <Alert variant="error">{operation.message.text}</Alert>
        ) : (
          <p role="status" className="text-sm text-positive">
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
        showCheckpoints
        onConsent={() => router.push("/candidate/onboarding?step=consent")}
      />
      {evaluation.manualFallbackPlatforms.length > 0 && (
        <Link
          prefetch={false}
          href="/candidate/onboarding?step=platforms"
          className={`text-sm ${linkStyle}`}
        >
          Review linked accounts
        </Link>
      )}
    </div>
  );

  return (
    <Card as="section">
      <CardContent className="px-4 py-3">
        {completed ? (
          <details>
            <summary className="cursor-pointer py-1 text-sm font-semibold">
              Evaluation complete{" "}
              <span className="ml-1 font-normal text-foreground-muted">
                · Status and rerun
                {statusDate && (
                  <>
                    {" "}
                    ·{" "}
                    <time dateTime={statusDate}>{reportDate(statusDate)}</time>
                  </>
                )}
              </span>
            </summary>
            <div className="mt-3">{content}</div>
          </details>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-sm font-semibold">Evaluation status</h2>
              {statusDate && (
                <time
                  className="text-xs text-foreground-muted"
                  dateTime={statusDate}
                >
                  {reportDate(statusDate)}
                </time>
              )}
            </div>
            {content}
          </div>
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
