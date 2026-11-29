"use server";

import { CreateScorecardShareSchema } from "@devrank/contracts";
import { ApiClientError, apiFetch, requestApi } from "../../../../lib/api";
import { runCandidateAction } from "../../../../lib/candidate-action";
import { candidatePath } from "../onboarding/data";
import { shareResponse } from "./data";

const path = `${candidatePath}/scorecard/share`;

export async function createScorecardLink(input: unknown) {
  return runCandidateAction((token) => {
    const parsed = CreateScorecardShareSchema.safeParse(input);
    if (!parsed.success)
      throw new ApiClientError(400, "Check the snapshot and expiration.");
    return requestApi(path, token, shareResponse, "POST", parsed.data);
  });
}

export async function deleteScorecardLink() {
  return runCandidateAction(async (token) => {
    const result = await apiFetch(path, token, { method: "DELETE" });
    if (result.status !== 204)
      throw new ApiClientError(
        result.status,
        "DevRank could not revoke the link. Try again.",
      );
    return true;
  });
}
