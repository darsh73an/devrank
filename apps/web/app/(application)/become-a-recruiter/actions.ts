"use server";
import {
  ApiSuccessResponseSchema,
  ApplicationSummarySchema,
} from "@devrank/contracts";
import { acceptInvitation, requestApi } from "../../../lib/api";
import { runAuthenticatedAction } from "../../../lib/authenticated-action";
export async function submitApplication(input: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      "/api/v1/recruiter-applications",
      token,
      ApiSuccessResponseSchema(ApplicationSummarySchema),
      "POST",
      input,
    ),
  );
}
export async function redeemInvitation(invitation: string, title: string) {
  return runAuthenticatedAction((token) =>
    acceptInvitation(token, { token: invitation, ...(title && { title }) }),
  );
}

export async function cancelApplication(id: string) {
  return runAuthenticatedAction((token) =>
    requestApi(
      "/api/v1/recruiter-applications/" + encodeURIComponent(id) + "/cancel",
      token,
      ApiSuccessResponseSchema(ApplicationSummarySchema),
      "POST",
      {},
    ),
  );
}
