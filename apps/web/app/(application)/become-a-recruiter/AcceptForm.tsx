"use client";
import { useRouter } from "next/navigation";
import { Alert, Button } from "../../../components/ui";
import { useOperation } from "../../../lib/use-operation";
import { ConfirmAction } from "../../../components/ui/ConfirmAction";
import { redeemInvitation, cancelApplication } from "./actions";
export function AcceptForm({ approved = false }: { approved?: boolean }) {
  const router = useRouter(),
    operation = useOperation();
  return (
    <details open={approved || undefined} className="ui-card px-4 sm:px-5">
      <summary className="cursor-pointer py-3 font-semibold">
        Accept a recruiter invitation
      </summary>
      <form
        className="space-y-3 border-t border-line py-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          void operation.execute(
            () =>
              redeemInvitation(
                String(fields.get("token")),
                String(fields.get("title")),
              ),
            () => {
              router.replace("/recruiter/dashboard");
              router.refresh();
            },
          );
        }}
      >
        <p className="text-sm text-foreground-muted">
          Sign in with the verified email the invitation was issued to. Enter
          the token your administrator shared privately.
        </p>
        <p className="text-sm">
          Activation replaces your developer workspace. Evaluations stop, all
          candidate permissions are withdrawn and public links and recruiter
          visibility end. Past assessments, profile and resume data are
          retained. Use Settings → Data management to export personal data,
          delete developer history or request account deletion. You cannot
          switch back here.
        </p>
        <label className="block">
          Professional title
          <input
            className="form-control mt-1"
            name="title"
            maxLength={120}
            required
          />
        </label>
        <label className="block">
          Invitation token
          <input
            name="token"
            className="form-control mt-1"
            type="password"
            autoComplete="off"
            maxLength={256}
            required
          />
        </label>
        {operation.message && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
        <Button type="submit" loading={operation.busy}>
          Activate recruiter workspace
        </Button>
      </form>
    </details>
  );
}

export function CancelApplication({ id }: { id: string }) {
  const operation = useOperation(),
    router = useRouter();
  return (
    <>
      <ConfirmAction
        title="Cancel application?"
        confirmLabel="Confirm cancellation"
        consequence="This invalidates any invitation. You can apply again for a new review."
        loading={operation.busy}
        run={() =>
          operation.execute(
            () => cancelApplication(id),
            () => {
              router.refresh();
            },
          )
        }
      >
        Cancel application
      </ConfirmAction>
      {operation.message && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
    </>
  );
}
