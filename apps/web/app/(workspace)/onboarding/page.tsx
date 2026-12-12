import { redirect } from "next/navigation";
import {
  getAccount,
  getSessionToken,
  workspacePath,
} from "../../../lib/session";
import { requestApi } from "../../../lib/api";
import {
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
} from "@devrank/contracts";

export default async function OnboardingPage() {
  const account = await getAccount();
  if (account.role !== "candidate" || account.candidateProfile)
    redirect(workspacePath(account));
  await requestApi(
    "/api/v1/auth/developer",
    await getSessionToken(),
    ApiSuccessResponseSchema(AuthMeResponseSchema),
    "POST",
  );
  redirect("/candidate/onboarding");
}
