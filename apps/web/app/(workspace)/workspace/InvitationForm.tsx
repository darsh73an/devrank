"use client";

import type { RecruiterInvitation } from "@devrank/contracts";
import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
} from "../../../components/ui";
import { useOperation } from "../../../lib/use-operation";
import { createInvitation } from "./actions";

export function InvitationForm() {
  const operation = useOperation();
  const [invitation, setInvitation] =
    useState<Pick<RecruiterInvitation, "email" | "token" | "expiresAt">>();
  const [revealed, setRevealed] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");

  return (
    <Card as="section">
      <CardHeader>
        <h2>{invitation ? "Invitation created" : "Invite a recruiter"}</h2>
      </CardHeader>
      <CardContent>
        {invitation ? (
          <div className="space-y-4">
            <p className="text-sm break-words">
              Share this token privately with{" "}
              <strong>{invitation.email}</strong>. It expires on{" "}
              <time dateTime={invitation.expiresAt}>
                {new Date(invitation.expiresAt).toLocaleString()}
              </time>
              .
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
                  } catch {
                    setCopyMessage("Reveal the token and copy it manually.");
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
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setInvitation(undefined);
                  setRevealed(false);
                  setCopyMessage("");
                }}
              >
                Dismiss
              </Button>
            </div>
            <p role="status" className="text-sm">
              {copyMessage}
            </p>
          </div>
        ) : (
          <form
            method="post"
            aria-busy={operation.busy}
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void operation.execute(
                () =>
                  createInvitation({
                    email: fields.get("email"),
                    companyName: fields.get("companyName"),
                    expiresInDays: Number(fields.get("expiresInDays")),
                  }),
                setInvitation,
              );
            }}
            className="space-y-4"
          >
            {operation.message && (
              <Alert variant="error">{operation.message.text}</Alert>
            )}
            <fieldset
              disabled={operation.busy}
              className="grid gap-4 text-sm font-medium"
            >
              <label>
                Recruiter email
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="off"
                  className="form-control mt-1"
                />
              </label>
              <label>
                Company name
                <input
                  name="companyName"
                  required
                  maxLength={120}
                  className="form-control mt-1"
                />
              </label>
              <label>
                Invitation expiry (days)
                <input
                  name="expiresInDays"
                  type="number"
                  min={1}
                  max={90}
                  step={1}
                  defaultValue={7}
                  required
                  className="form-control mt-1"
                />
              </label>
            </fieldset>
            <Button type="submit" loading={operation.busy}>
              {operation.busy ? "Creating…" : "Create invitation"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
