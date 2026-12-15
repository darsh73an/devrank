import { z } from "zod";
import type { UserRole } from "./roles";

const notificationFields = {
  evaluationCompleted: z.boolean(),
  evaluationFailed: z.boolean(),
  recruiterApplicationUpdates: z.boolean(),
  supportTicketReplies: z.boolean(),
  recruitmentActivity: z.boolean(),
  platformVerificationUpdates: z.boolean(),
};

export const NotificationPreferencesSchema = z
  .strictObject(notificationFields)
  .partial();

export const UpdateNotificationPreferencesSchema =
  NotificationPreferencesSchema.refine(
    (preferences) =>
      Object.values(preferences).some((value) => value !== undefined),
    "Select at least one preference to update.",
  );

export type NotificationPreferences = z.infer<
  typeof NotificationPreferencesSchema
>;
export type NotificationEvent = keyof NotificationPreferences;

export const NOTIFICATION_EVENTS_BY_ROLE = {
  candidate: [
    "evaluationCompleted",
    "evaluationFailed",
    "recruiterApplicationUpdates",
    "supportTicketReplies",
    "recruitmentActivity",
    "platformVerificationUpdates",
  ],
  recruiter: [
    "recruiterApplicationUpdates",
    "supportTicketReplies",
    "recruitmentActivity",
  ],
  admin: ["supportTicketReplies"],
} as const satisfies Record<UserRole, readonly NotificationEvent[]>;
