"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "../../../components/ui";
import { Icon } from "../../../components/ui/Icon";
import { chooseRole } from "./actions";

const roles = [
  {
    value: "candidate",
    label: "Candidate",
    description:
      "Build a developer profile and see how your skills match a target role.",
  },
  {
    value: "recruiter",
    label: "Recruiter",
    description: "Use an invitation to set up a recruiting workspace.",
  },
] as const;

export function RoleForm() {
  const [role, setRole] = useState<"candidate" | "recruiter" | null>(null);
  const [invitation, setInvitation] = useState("");
  const [error, action, pending] = useActionState(chooseRole, null);

  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      {error && <Alert variant="error">{error}</Alert>}
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">Account role</legend>
        {roles.map(({ value, label, description }) => (
          <label
            key={value}
            className="ui-card flex cursor-pointer items-start gap-3 p-4 transition-colors hover:bg-surface-muted has-checked:border-accent has-checked:bg-accent-subtle"
          >
            <input
              type="radio"
              name="role"
              value={value}
              checked={role === value}
              onChange={() => setRole(value)}
              required
              className="mt-1 accent-accent"
            />
            <span className="min-w-0">
              <span className="icon-tile mb-2">
                <Icon name={value === "candidate" ? "user" : "briefcase"} />
              </span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="block text-sm text-foreground-muted">
                {description}
              </span>
            </span>
          </label>
        ))}
        {role === "recruiter" && (
          <div className="pt-2 sm:col-span-2">
            <label
              htmlFor="invitationToken"
              className="block text-sm font-medium mb-1"
            >
              Invitation token
            </label>
            <input
              id="invitationToken"
              name="invitationToken"
              type="password"
              autoComplete="off"
              value={invitation}
              onChange={(event) => setInvitation(event.target.value)}
              required
              maxLength={256}
              className="form-control"
            />
          </div>
        )}
      </fieldset>
      <Button
        type="submit"
        disabled={!role}
        loading={pending}
        className="w-full"
      >
        {pending ? "Setting up…" : "Continue"}
      </Button>
    </form>
  );
}
