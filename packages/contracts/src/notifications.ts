import { z } from "zod";
import {
  ApiSuccessResponseSchema,
  IdSchema,
  IsoDateTimeSchema,
} from "./common";

export const NotificationCategorySchema = z.enum([
  "evaluation",
  "verification",
  "application",
  "recruitment",
  "support",
  "operations",
]);
export type NotificationCategory = z.infer<typeof NotificationCategorySchema>;

const internalDestinations = new Set([
  "/candidate/dashboard",
  "/settings/connected-accounts",
  "/become-a-recruiter",
  "/workspace",
]);
const destinationWithReference =
  /^(?:\/workspace\/applications\/|\/recruiter\/dashboard\?tab=pipeline&job=|\/(?:contact\/tickets|workspace\/support)\?ticket=)([a-zA-Z0-9_-]{1,128})$/;

export const NotificationDestinationSchema = z
  .string()
  .max(200)
  .refine((value) => {
    if (internalDestinations.has(value)) return true;
    const match = destinationWithReference.exec(value);
    return match?.[0] === value;
  }, "Invalid notification destination");

export const notificationRetentionDays = 90;

const cursorSchema = z
  .string()
  .max(165)
  .refine((value) => {
    const [createdAt, id, rest] = value.split("~");
    return (
      rest === undefined &&
      IsoDateTimeSchema.safeParse(createdAt).success &&
      IdSchema.safeParse(id).data === id &&
      id !== undefined
    );
  }, "Invalid notification cursor");

export const NotificationQuerySchema = z.strictObject({
  status: z.enum(["all", "unread", "read"]).default("all"),
  category: NotificationCategorySchema.optional(),
  cursor: cursorSchema.optional(),
  limit: z
    .string()
    .regex(/^([1-9]|[12][0-9]|30)$/)
    .default("20")
    .transform(Number),
});

export const NotificationSchema = z.object({
  id: IdSchema,
  category: NotificationCategorySchema,
  title: z.string().min(1).max(100),
  message: z.string().min(1).max(240),
  createdAt: IsoDateTimeSchema,
  readAt: IsoDateTimeSchema.nullable(),
  destination: NotificationDestinationSchema,
});
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationListResponseSchema = ApiSuccessResponseSchema(
  z.object({
    items: NotificationSchema.array(),
    nextCursor: cursorSchema.nullable(),
  }),
);
export const NotificationCountResponseSchema = ApiSuccessResponseSchema(
  z.object({ unreadCount: z.number().int().nonnegative() }),
);
export const NotificationActionResponseSchema = ApiSuccessResponseSchema(
  z.object({ changed: z.number().int().nonnegative() }),
);
