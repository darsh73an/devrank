"use client";
import { useRouter } from "next/navigation";
import { Alert, Button } from "../../../components/ui";
import { useOperation } from "../../../lib/use-operation";
import { redeemInvitation } from "./actions";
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
