"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOperation } from "../../../../../lib/use-operation";
import { Button, Alert } from "../../../../../components/ui";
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
    void operation.execute(
      () => review(id, status === "Approved" ? { status } : { status, reason }),
      () => router.refresh(),
    );
  }
  if (renew)
    return (
      <div>
        <Button
          loading={operation.busy}
          onClick={() =>
            void operation.execute(
              () => createInvitation({ applicationId: id }),
              () => router.refresh(),
            )
          }
        >
          Issue replacement invitation
        </Button>
        {operation.message && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
      </div>
    );
  return (
    <section className="ui-card p-5 space-y-3">
      <h2>Application decision</h2>
      <label className="block">
        Internal rejection reason (optional)
        <textarea
          className="form-control"
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={operation.busy} onClick={() => decide("Approved")}>
          Approve and issue invitation
        </Button>
        <Button
          variant="secondary"
          disabled={operation.busy}
          onClick={() => decide("Rejected")}
        >
          Reject application
        </Button>
      </div>
      {operation.busy && <p role="status">Recording decision…</p>}
      {operation.message && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
    </section>
  );
}
