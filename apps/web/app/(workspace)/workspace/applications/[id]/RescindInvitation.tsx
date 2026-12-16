"use client";

import { useRouter } from "next/navigation";
import { Alert } from "../../../../../components/ui";
import { ConfirmAction } from "../../../../../components/ui/ConfirmAction";
import { useOperation } from "../../../../../lib/use-operation";
import { revokeInvitation } from "../../actions";

export function RescindInvitation({ id }: { id: string }) {
  const operation = useOperation();
  const router = useRouter();
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <ConfirmAction
        title="Revoke invitation?"
        confirmLabel="Revoke invitation"
        variant="secondary"
        consequence="The applicant can no longer redeem this invitation. The approved application stays on record."
        loading={operation.busy}
        run={() =>
          operation.execute(
            () => revokeInvitation(id),
            () => {
              router.refresh();
              return "Invitation revoked.";
            },
          )
        }
      >
        Revoke invitation
      </ConfirmAction>
      {operation.message?.error && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
    </div>
  );
}
