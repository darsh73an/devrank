"use server";
import {
  ApiSuccessResponseSchema,
  ApplicationSummarySchema,
  IdSchema,
} from "@devrank/contracts";
import { runAuthenticatedAction } from "../../../../../lib/authenticated-action";
import { requestApi } from "../../../../../lib/api";
export async function review(id: string, decision: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      "/api/v1/admin/recruiter-applications/" + IdSchema.parse(id) + "/review",
      token,
      ApiSuccessResponseSchema(ApplicationSummarySchema),
      "POST",
      decision,
    ),
  );
}
