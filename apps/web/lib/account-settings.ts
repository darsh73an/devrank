import {
  ApiSuccessResponseSchema,
  NotificationPreferencesSchema,
} from "@devrank/contracts";

export const accountSettingsApi = "/api/v1/account/settings";
export const settingsPath = "/settings";
export const accountManagementPath = "/settings/security";
export const securityPath = "/settings/security/security";
export const notificationResponse = ApiSuccessResponseSchema(
  NotificationPreferencesSchema,
);

export const personalDataFilename = "devrank-personal-data.json";
export const personalDataHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'",
};
