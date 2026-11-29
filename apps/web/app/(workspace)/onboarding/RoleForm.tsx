"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "../../../components/ui";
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
      <fieldset disabled={pending} className="space-y-2">
        <legend className="sr-only">Account role</legend>
        {roles.map(({ value, label, description }) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-300 p-3 has-checked:border-blue-600 has-checked:bg-blue-50 dark:border-slate-700 dark:has-checked:border-blue-500 dark:has-checked:bg-blue-950"
          >
            <input
              type="radio"
              name="role"
              value={value}
              checked={role === value}
              onChange={() => setRole(value)}
              required
              className="mt-1 accent-blue-600"
            />
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400">
                {description}
              </span>
            </span>
          </label>
        ))}
        {role === "recruiter" && (
          <div className="pt-2">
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
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-600"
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
