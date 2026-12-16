"use client";
import { notify } from "../../../components/ui/Toast";
import { useState } from "react";
import type { RecruiterInvitation } from "@devrank/contracts";
import { Button } from "../../../components/ui";
export function InvitationToken({
  invitation,
}: {
  invitation: Pick<RecruiterInvitation, "email" | "token" | "expiresAt">;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");

  return (
    <div className="space-y-4">
      <p className="text-sm break-words">
        This single-use invitation is bound to{" "}
        <strong>{invitation.email}</strong>. Share it privately. It expires on{" "}
        <time dateTime={invitation.expiresAt}>
          {new Date(invitation.expiresAt).toLocaleString()}
        </time>
        . Ask the recipient to sign in on the Become a Recruiter page and select
        Accept a recruiter invitation.
      </p>
      <label className="block text-sm font-medium">
        Invitation token
        <input
          className="form-control mt-1 font-mono"
          readOnly
          autoComplete="off"
          spellCheck={false}
          value={revealed ? invitation.token : "••••••••••••••••"}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(invitation.token);
              setCopyMessage("Token copied.");
              notify("success", "Token copied.");
            } catch {
              setCopyMessage("Reveal the token and copy it manually.");
              notify("warning", "Reveal the token and copy it manually.");
            }
          }}
        >
          Copy token
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setRevealed(!revealed)}
        >
          {revealed ? "Hide token" : "Reveal token"}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {copyMessage}
      </p>
    </div>
  );
}
