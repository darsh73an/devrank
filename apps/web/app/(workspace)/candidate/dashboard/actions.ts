"use server";

import { CreateScorecardShareSchema } from "@devrank/contracts";
import { ApiClientError, apiFetch, requestApi } from "../../../../lib/api";
import { runAuthenticatedAction } from "../../../../lib/authenticated-action";
import { candidatePath } from "../onboarding/data";
import { shareResponse } from "./data";

const path = `${candidatePath}/scorecard/share`;

export async function createScorecardLink(input: unknown) {
  return runAuthenticatedAction((token) => {
    const parsed = CreateScorecardShareSchema.safeParse(input);
    if (!parsed.success)
      throw new ApiClientError(400, "Check the snapshot and expiration.");
    return requestApi(path, token, shareResponse, "POST", parsed.data);
  });
}

export async function deleteScorecardLink() {
  return runAuthenticatedAction(async (token) => {
    const result = await apiFetch(path, token, { method: "DELETE" });
    if (result.status !== 204)
      throw new ApiClientError(
        result.status,
        "DevRank could not revoke the link. Try again.",
      );
    return true;
  });
}
