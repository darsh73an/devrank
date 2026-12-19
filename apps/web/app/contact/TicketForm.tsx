"use client";

import { useCallback, useRef, type ReactNode } from "react";
import { useFormChanges } from "../../lib/unsaved";
import { Alert, Button } from "../../components/ui";
import { ConfirmAction } from "../../components/ui/ConfirmAction";
import { useOperation } from "../../lib/use-operation";

export function TicketForm({
  action,
  children,
  label,
  settings = false,
  success = "Response saved.",
}: {
  action: (data: FormData) => Promise<void>;
  children: ReactNode;
  label: string;
  settings?: boolean;
  success?: string;
}) {
  const changes = useFormChanges();
  const form = useRef<HTMLFormElement>(null);
  const operation = useOperation();
  const attach = useCallback(
    (node: HTMLFormElement | null) => {
      form.current = node;
      changes.ref(node);
    },
    [changes.ref],
  );
  function save(data: FormData) {
    return operation.execute(
      async () => {
        await action(data);
        return { data: true };
      },
      () => {
        if (!settings) form.current?.reset();
        changes.markSaved();
        return settings ? "Ticket updated." : success;
      },
    );
  }
  return (
    <form
      ref={attach}
      className="support-form space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (!settings) void save(data);
      }}
    >
      <fieldset inert={operation.busy} className="space-y-2">
        {children}
      </fieldset>
      {operation.message?.error && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
      {settings ? (
        <ConfirmAction
          title="Update ticket?"
          confirmLabel="Save changes"
          confirmVariant="primary"
          consequence="Save the selected status and priority. Submitters can reply only to open and in-progress tickets."
          run={() => save(new FormData(form.current!))}
        >
          {label}
        </ConfirmAction>
      ) : (
        <Button loading={operation.busy}>{label}</Button>
      )}
    </form>
  );
}
