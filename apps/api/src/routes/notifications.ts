import { Router, type RequestHandler } from "express";
import {
  IdSchema,
  NotificationQuerySchema,
  NotificationSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";
import { requireAuth } from "../middleware/auth";
import {
  limitNotificationReads,
  limitNotificationWrites,
} from "../middleware/recruiterRateLimit";
import { notificationCutoff } from "../services/notifications";

const route =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

const missingNotification = () =>
  Object.assign(new Error("Notification not found."), { status: 404 });

export function createNotificationsRouter(auth: RequestHandler = requireAuth) {
  const router = Router();
  router.use(auth, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    limitNotificationReads,
    route(async (req, res) => {
      const { status, category, cursor, limit } = NotificationQuerySchema.parse(
        req.query,
      );
      const [before, beforeId] = cursor?.split("~") ?? [];
      const boundary =
        before && beforeId
          ? {
              createdAt: { lte: new Date(before) },
              OR: [
                { createdAt: { lt: new Date(before) } },
                { createdAt: new Date(before), id: { lt: beforeId } },
              ],
            }
          : undefined;
      const rows = await prisma.notification.findMany({
        where: {
          userId: req.authUser!.id,
          createdAt: { gte: notificationCutoff() },
          category,
          ...(status !== "all" && {
            readAt: status === "unread" ? null : { not: null },
          }),
          AND: boundary,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit + 1,
        select: {
          id: true,
          category: true,
          title: true,
          message: true,
          destination: true,
          readAt: true,
          createdAt: true,
        },
      });
      const items = rows.slice(0, limit).map((item) =>
        NotificationSchema.parse({
          ...item,
          createdAt: item.createdAt.toISOString(),
          readAt: item.readAt?.toISOString() ?? null,
        }),
      );
      const last = items.at(-1);
      const nextCursor =
        last && rows.length > limit ? last.createdAt + "~" + last.id : null;
      res.json({
        success: true,
        data: { items, nextCursor },
        requestId: req.requestId,
      });
    }),
  );

  router.get(
    "/unread-count",
    limitNotificationReads,
    route(async (req, res) => {
      const unreadCount = await prisma.notification.count({
        where: {
          userId: req.authUser!.id,
          readAt: null,
          createdAt: { gte: notificationCutoff() },
        },
      });
      res.json({
        success: true,
        data: { unreadCount },
        requestId: req.requestId,
      });
    }),
  );

  router.patch(
    "/read-all",
    limitNotificationWrites,
    route(async (req, res) => {
      const { count } = await prisma.notification.updateMany({
        where: {
          userId: req.authUser!.id,
          readAt: null,
          createdAt: { gte: notificationCutoff() },
        },
        data: { readAt: new Date() },
      });
      res.json({
        success: true,
        data: { changed: count },
        requestId: req.requestId,
      });
    }),
  );

  router.patch(
    "/:id/read",
    limitNotificationWrites,
    route(async (req, res) => {
      const where: Prisma.NotificationWhereInput = {
        id: IdSchema.parse(req.params.id),
        userId: req.authUser!.id,
        createdAt: { gte: notificationCutoff() },
      };
      const { count } = await prisma.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
      if (
        !count &&
        !(await prisma.notification.findFirst({ where, select: { id: true } }))
      )
        throw missingNotification();
      res.json({
        success: true,
        data: { changed: count },
        requestId: req.requestId,
      });
    }),
  );

  router.delete(
    "/:id",
    limitNotificationWrites,
    route(async (req, res) => {
      const { count } = await prisma.notification.deleteMany({
        where: {
          id: IdSchema.parse(req.params.id),
          userId: req.authUser!.id,
          createdAt: { gte: notificationCutoff() },
        },
      });
      if (!count) throw missingNotification();
      res.json({
        success: true,
        data: { changed: count },
        requestId: req.requestId,
      });
    }),
  );
  return router;
}
