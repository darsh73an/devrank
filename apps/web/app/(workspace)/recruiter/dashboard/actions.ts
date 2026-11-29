"use server";

import {
  CompareCandidatesSchema,
  CreateJobPostingSchema,
  IdSchema,
  RecruiterDecisionSchema,
  ShortlistCandidateSchema,
  UpdateJobPostingSchema,
  UpdateRecruiterPipelineSchema,
} from "@devrank/contracts";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { runAuthenticatedAction } from "../../../../lib/authenticated-action";
import {
  comparisonResponse,
  entryResponse,
  jobResponse,
  recruiterApi,
} from "./data";

function checked<T>(result: { success: true; data: T } | { success: false }) {
  if (result.success) return result.data;
  throw new ApiClientError(400, "Check the submitted fields and try again.");
}

const jobPath = (id: unknown) =>
  `${recruiterApi}/jobs/${checked(IdSchema.safeParse(id))}`;
const candidatePath = (id: unknown) =>
  `${recruiterApi}/candidates/${checked(IdSchema.safeParse(id))}`;

export async function saveJob(id: string | null, input: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      id === null ? `${recruiterApi}/jobs` : jobPath(id),
      token,
      jobResponse,
      id === null ? "POST" : "PATCH",
      checked(
        (id === null ? CreateJobPostingSchema : UpdateJobPostingSchema)
          .strict()
          .safeParse(input),
      ),
    ),
  );
}

export async function closeJob(id: string) {
  return runAuthenticatedAction((token) =>
    requestApi(`${jobPath(id)}/close`, token, jobResponse, "POST"),
  );
}

export async function compare(input: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      `${recruiterApi}/compare`,
      token,
      comparisonResponse,
      "POST",
      checked(CompareCandidatesSchema.safeParse(input)),
    ),
  );
}

export async function shortlist(job: string, input: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      `${jobPath(job)}/pipeline`,
      token,
      entryResponse,
      "POST",
      checked(ShortlistCandidateSchema.safeParse(input)),
    ),
  );
}

export async function updateEntry(
  job: string,
  candidate: string,
  input: unknown,
) {
  return runAuthenticatedAction((token) =>
    requestApi(
      `${jobPath(job)}/pipeline/${checked(IdSchema.safeParse(candidate))}`,
      token,
      entryResponse,
      "PATCH",
      checked(UpdateRecruiterPipelineSchema.safeParse(input)),
    ),
  );
}

export async function decide(candidate: string, input: unknown) {
  return runAuthenticatedAction((token) =>
    requestApi(
      `${candidatePath(candidate)}/decision`,
      token,
      entryResponse,
      "POST",
      checked(RecruiterDecisionSchema.safeParse(input)),
    ),
  );
}
