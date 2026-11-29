"use server";

import { SelectUserRoleSchema } from "@devrank/contracts";
import { redirect } from "next/navigation";
import { ApiClientError, selectRole } from "../../../lib/api";
import { getSessionToken, workspacePath } from "../../../lib/session";

export async function chooseRole(_previous: string | null, formData: FormData) {
  const token = await getSessionToken();
  const role = formData.get("role");
  const invitation = String(formData.get("invitationToken") ?? "").trim();
  if (role === "recruiter" && !invitation)
    return "Enter your recruiter invitation token.";

  const input = SelectUserRoleSchema.safeParse({
    role,
    ...(role === "recruiter" && { invitationToken: invitation }),
  });
  if (!input.success) return "Check your role and invitation, then try again.";

  let destination: string;
  try {
    const account = await selectRole(token, input.data);
    destination =
      account.role === "candidate" && account.candidateProfile
        ? "/candidate/onboarding"
        : workspacePath(account);
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    if (error.status !== 409) return error.message;
    destination = "/workspace";
  }
  redirect(destination);
}
