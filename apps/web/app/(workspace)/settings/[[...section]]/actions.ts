"use server";

import {
  ApiSuccessResponseSchema,
  DeleteCandidateProfileResponseSchema,
  UpdateNotificationPreferencesSchema,
} from "@devrank/contracts";
import {
  accountSettingsApi,
  notificationResponse,
} from "../../../../lib/account-settings";
import { requestApi } from "../../../../lib/api";
import { runAuthenticatedAction } from "../../../../lib/authenticated-action";

export async function saveNotificationPreferences(input: unknown) {
  const parsed = UpdateNotificationPreferencesSchema.safeParse(input);
  if (!parsed.success)
    return {
      error: "Check your notification preferences and try again.",
      status: 400,
    };
  return runAuthenticatedAction((token) =>
    requestApi(
      `${accountSettingsApi}/notifications`,
      token,
      notificationResponse,
      "PATCH",
      parsed.data,
    ),
  );
}

export async function removeDeveloperHistory() {
  return runAuthenticatedAction((token) =>
    requestApi(
      "/api/v1/candidate/profile",
      token,
      ApiSuccessResponseSchema(DeleteCandidateProfileResponseSchema),
      "DELETE",
    ),
  );
}
