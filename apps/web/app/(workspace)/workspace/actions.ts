"use server";

import {
  ApiSuccessResponseSchema,
  CreateRecruiterInvitationSchema,
  RecruiterInvitationSchema,
} from "@devrank/contracts";
import { ApiClientError, requestApi } from "../../../lib/api";
import { runAuthenticatedAction } from "../../../lib/authenticated-action";

const invitationResponse = ApiSuccessResponseSchema(RecruiterInvitationSchema);

export async function createInvitation(input: unknown) {
  return runAuthenticatedAction(async (sessionToken) => {
    const fields = CreateRecruiterInvitationSchema.safeParse(input);
    if (!fields.success) {
      throw new ApiClientError(
        400,
        "Enter a valid email, company name and expiry of 1–90 days.",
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
