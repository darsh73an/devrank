"use client";

import { useRouter } from "next/navigation";
import { notify } from "../../../components/ui/Toast";
import { ConfirmAction } from "../../../components/ui/ConfirmAction";
import { useOperation } from "../../../lib/use-operation";
import { retryCollection } from "./actions";

export function RetryJob({ id, run }: { id: string; run: string }) {
  const router = useRouter();
  const operation = useOperation({ inline: true });
  return (
    <div className="space-y-2">
      <ConfirmAction
        title="Retry failed evaluation?"
        confirmLabel="Queue retry"
        confirmVariant="primary"
        variant="secondary"
        consequence={`Request a replay of run ${run}. The worker will process it when it is available.`}
        loading={operation.busy}
        run={() =>
          operation.execute(
            () => retryCollection(id),
            () => {
              router.refresh();
              notify("success", "Evaluation retry queued.");
            },
          )
        }
      >
        Retry job
      </ConfirmAction>
    </div>
  );
}
