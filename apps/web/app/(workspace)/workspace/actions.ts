"use server";

import {
  ApiSuccessResponseSchema,
  CreateRecruiterInvitationSchema,
  CollectionRunSchema,
  IdSchema,
  RecruiterInvitationSchema,
} from "@devrank/contracts";
import { z } from "zod";
import { ApiClientError, requestApi } from "../../../lib/api";
import { runAuthenticatedAction } from "../../../lib/authenticated-action";

const invitationResponse = ApiSuccessResponseSchema(RecruiterInvitationSchema);

export async function createInvitation(input: unknown) {
  return runAuthenticatedAction(async (sessionToken) => {
    const fields = CreateRecruiterInvitationSchema.safeParse(input);
    if (!fields.success) {
      throw new ApiClientError(
        400,
        "Choose an approved application and a valid expiry.",
      );
    }
    const { email, token, expiresAt } = await requestApi(
      "/api/v1/admin/invitations",
      sessionToken,
      invitationResponse,
      "POST",
      fields.data,
      "DevRank could not create the invitation. Try again.",
    );
    return { email, token, expiresAt };
  });
}

export async function revokeInvitation(id: string) {
  return runAuthenticatedAction(async (sessionToken) => {
    const parsed = IdSchema.safeParse(id);
    if (!parsed.success)
      throw new ApiClientError(400, "Invalid invitation reference.");
    return requestApi(
      `/api/v1/admin/invitations/${parsed.data}`,
      sessionToken,
      ApiSuccessResponseSchema(
        z.object({ deleted: z.literal(true), id: IdSchema }),
      ),
      "DELETE",
    );
  });
}

export async function retryCollection(id: string) {
  return runAuthenticatedAction(async (sessionToken) => {
    const parsed = IdSchema.safeParse(id);
    if (!parsed.success)
      throw new ApiClientError(400, "Invalid job reference.");
    const run = await requestApi(
      `/api/v1/admin/dlq/${parsed.data}/retry`,
      sessionToken,
      ApiSuccessResponseSchema(CollectionRunSchema),
      "POST",
    );
    return { id: run.id };
  });
}
