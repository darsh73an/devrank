import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  NotificationPreferencesSchema,
  NOTIFICATION_EVENTS_BY_ROLE,
  UpdateNotificationPreferencesSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import {
  limitNotificationPreferenceWrites,
  limitPersonalDataExports,
} from "../middleware/recruiterRateLimit";
import { streamPersonalData } from "../services/personalData";

const notificationResponse = ApiSuccessResponseSchema(
  NotificationPreferencesSchema,
);

export function createAccountSettingsRouter(
  auth: RequestHandler = requireAuth,
) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    next();
  }, auth);

  const preferences: RequestHandler = async (req, res, next) => {
    try {
      const { id, role } = req.authUser!;
      const events = NOTIFICATION_EVENTS_BY_ROLE[role];
      let stored;
      if (req.method === "PATCH") {
        const input = UpdateNotificationPreferencesSchema.parse(req.body);
        if (
          Object.keys(input).some(
            (key) => !events.some((event) => event === key),
          )
        ) {
          throw Object.assign(
            new Error("These preferences are unavailable for your role."),
            { status: 403 },
          );
        }
        stored = await prisma.accountNotificationPreferences.upsert({
          where: { userId: id },
          create: { userId: id, ...input },
          update: input,
        });
      } else {
        stored = await prisma.accountNotificationPreferences.findUnique({
          where: { userId: id },
        });
      }
      res.json(
        notificationResponse.parse({
          success: true,
          data: Object.fromEntries(
            events.map((event) => [event, stored?.[event] ?? false]),
          ),
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  };

  router.get("/notifications", preferences);
  router.patch(
    "/notifications",
    limitNotificationPreferenceWrites,
    preferences,
  );

  router.get("/export", limitPersonalDataExports, async (req, res, next) => {
    try {
      res.set("Content-Security-Policy", "sandbox; default-src 'none'");
      res.attachment("devrank-personal-data.json").type("application/json");
      let buffer = "";
      await streamPersonalData(req.authUser!.id, async (chunk) => {
        if (res.destroyed) throw Error("Download closed");
        buffer += chunk;
        if (buffer.length < 16384) return;
        await new Promise<void>((resolve, reject) => {
          res.write(buffer, (error) => (error ? reject(error) : resolve()));
        });
        buffer = "";
      });
      res.end(buffer);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.removeHeader("Content-Disposition");
      next(error);
    }
  });

  return router;
}
