"use client";
import { ConfirmAction } from "../../../../../components/ui/ConfirmAction";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOperation } from "../../../../../lib/use-operation";
import { Alert } from "../../../../../components/ui";
import { createInvitation } from "../../actions";
import { review } from "./actions";
export function ReviewForm({
  id,
  renew = false,
}: {
  id: string;
  renew?: boolean;
}) {
  const router = useRouter(),
    operation = useOperation();
  const [reason, setReason] = useState("");
  function decide(status: "Approved" | "Rejected") {
    return operation.execute(
      () => review(id, status === "Approved" ? { status } : { status, reason }),
      () => {
        router.refresh();
        return "Application decision recorded.";
      },
    );
  }
  if (renew)
    return (
      <div>
        <ConfirmAction
          title="Issue replacement invitation?"
          confirmLabel="Issue invitation"
          confirmVariant="primary"
          consequence="A new invitation token will be issued for this approved applicant."
          loading={operation.busy}
          run={() =>
            operation.execute(
              () => createInvitation({ applicationId: id }),
              () => {
                router.refresh();
                return "Replacement invitation issued.";
              },
            )
          }
        >
          Issue replacement invitation
        </ConfirmAction>
        {operation.message?.error && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
      </div>
    );
  return (
    <section className="ui-card p-5 space-y-3">
      <h2 className="section-heading">Application decision</h2>
      <p className="text-sm text-foreground-muted">
        Approval issues a single-use invitation to the applicant’s account
        email.
      </p>
      <label className="block text-sm font-medium">
        Internal rejection reason (optional)
        <textarea
          className="form-control"
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <ConfirmAction
          title="Approve application?"
          confirmLabel="Approve"
          confirmVariant="primary"
          consequence="Approval issues an email-bound invitation. The applicant must accept it before they can use the recruiter workspace."
          disabled={operation.busy}
          run={() => decide("Approved")}
        >
          Approve and issue invitation
        </ConfirmAction>
        <ConfirmAction
          title="Reject application?"
          confirmLabel="Reject"
          consequence="The application will be marked rejected. No recruiter invitation will be issued."
          variant="secondary"
          disabled={operation.busy}
          run={() => decide("Rejected")}
        >
          Reject application
        </ConfirmAction>
      </div>
      {operation.busy && <p role="status">Recording decision…</p>}
      {operation.message?.error && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
    </section>
  );
}
