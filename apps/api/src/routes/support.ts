import { createHash } from "node:crypto";
import { Router, type RequestHandler, type Request } from "express";
import {
  guestDraft,
  guestOutcome,
  supportChange,
  supportQuery,
  supportReply,
  supportSubmission,
  ticketReference,
} from "@devrank/contracts";
import type { SupportStatus } from "../generated/prisma/client";
import { stageNotification } from "../services/notifications";
import { prisma } from "../db";
import { requireAuth, requireRole } from "../middleware/auth";
import { limitSupportWrites } from "../middleware/recruiterRateLimit";

const route =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
const fail = (status: number, message: string) =>
  Object.assign(new Error(message), { status });
const summary = {
  reference: true,
  subject: true,
  category: true,
  status: true,
  createdAt: true,
} as const;
const staff = {
  name: true,
  email: true,
  priority: true,
  ownerId: true,
} as const;

export function createSupportRouter(
  authenticate = requireAuth,
  administrator = false,
) {
  const supportRouter = Router();
  const scope = (req: Request) =>
    administrator ? {} : { ownerId: req.authUser!.id };
  supportRouter.use((req, res, next) => {
    if (
      req.method === "POST" &&
      req.path === "/" &&
      !administrator &&
      !req.headers.authorization
    )
      return next();
    return authenticate(req, res, next);
  });
  supportRouter.use((req, res, next) =>
    administrator ? requireRole("admin")(req, res, next) : next(),
  );
  if (!administrator)
    supportRouter.post(
      "/",
      limitSupportWrites,
      route(async (req, res) => {
        const {
          submissionKey,
          name,
          email,
          subject,
          category,
          message,
          scoreId,
          component,
        } = supportSubmission.parse(req.body);
        const fields = {
          name,
          email,
          subject,
          category: scoreId ? "Developer evaluation and scoring" : category,
          message: scoreId
            ? `Snapshot ${scoreId} · Component ${component}\n${message}`
            : message,
        };
        const user = req.authUser;
        if (user && !user.email)
          throw fail(
            403,
            "Verify your primary email address before submitting.",
          );
        const data = {
          ...fields,
          email: user?.email ?? fields.email,
          ownerId: user?.id ?? null,
        };
        const key = createHash("sha256")
          .update(JSON.stringify([submissionKey, data]))
          .digest("hex");
        const ticket = await prisma.$transaction(async (tx) => {
          if (scoreId && component) {
            const score =
              user &&
              (await tx.candidateScore.findFirst({
                where: {
                  id: scoreId,
                  candidateProfile: { userId: user.id },
                  collectionRun: { status: "done" },
                },
                select: { componentBreakdown: true },
              }));
            if (
              !score ||
              !Array.isArray(score.componentBreakdown) ||
              !score.componentBreakdown.some(
                (item) =>
                  item &&
                  typeof item === "object" &&
                  !Array.isArray(item) &&
                  item.key === component,
              )
            )
              throw fail(
                404,
                "Assessment component unavailable. Reload your report.",
              );
          }
          const [created] = await tx.supportTicket.createManyAndReturn({
            data: { ...data, submissionKey: key },
            skipDuplicates: true,
            select: { reference: true },
          });
          if (!created)
            return tx.supportTicket.findUniqueOrThrow({
              where: { submissionKey: key },
              select: { reference: true },
            });
          await stageNotification(
            tx,
            "ticketOpened",
            created.reference,
            { admins: true, excludeUserId: user?.id },
            created.reference,
          );
          return created;
        });
        res
          .status(201)
          .json({ success: true, requestId: req.requestId, data: ticket });
      }),
    );
  supportRouter.get(
    "/",
    route(async (req, res) => {
      const { q, category, status, priority, page } = supportQuery.parse(
        req.query,
      );
      const where = {
        ...scope(req),
        category,
        status,
        ...(administrator && { priority }),
        ...(q && {
          OR: [
            { subject: { contains: q, mode: "insensitive" as const } },
            { reference: { contains: q } },
            ...(administrator
              ? [
                  { email: { contains: q, mode: "insensitive" as const } },
                  { name: { contains: q, mode: "insensitive" as const } },
                ]
              : []),
          ],
        }),
      };
      const [tickets, total] = await prisma.$transaction([
        prisma.supportTicket.findMany({
          where,
          select: { ...summary, ...(administrator && staff) },
          orderBy: [{ createdAt: "desc" }, { reference: "asc" }],
          skip: (page - 1) * 20,
          take: 20,
        }),
        prisma.supportTicket.count({ where }),
      ]);
      const metrics = administrator
        ? await prisma.supportTicket.groupBy({ by: ["status"], _count: true })
        : undefined;
      res.json({
        success: true,
        requestId: req.requestId,
        data: { tickets, total, metrics },
      });
    }),
  );
  supportRouter.get(
    "/:reference",
    route(async (req, res) => {
      const reference = ticketReference.parse(req.params.reference);
      const ticket = await prisma.supportTicket.findFirst({
        where: { reference, ...scope(req) },
        select: {
          ...summary,
          ...(administrator && staff),
          message: true,
          replies: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            ...(!administrator && { where: { guestState: null } }),
            select: {
              administrator: true,
              message: true,
              createdAt: true,
              ...(administrator && {
                id: true,
                guestState: true,
                guestRecordedAt: true,
              }),
            },
          },
        },
      });
      if (!ticket) throw fail(404, "Ticket not found");
      res.json({ success: true, requestId: req.requestId, data: ticket });
    }),
  );
  supportRouter.post(
    "/:reference/replies",
    limitSupportWrites,
    route(async (req, res) => {
      const reference = ticketReference.parse(req.params.reference);
      const draft = administrator && req.body?.kind === "guestDraft";
      const { message } = draft
        ? guestDraft.parse(req.body)
        : supportReply.parse(req.body);
      await prisma.$transaction(async (tx) => {
        const updated = await tx.supportTicket.updateMany({
          where: {
            reference,
            ...scope(req),
            ...(draft && { ownerId: null }),
            status: { in: ["Open", "InProgress"] },
          },
          data: { updatedAt: new Date() },
        });
        if (!updated.count) throw fail(404, "Active ticket not found");
        const reply = await tx.supportReply.create({
          data: {
            reference,
            message,
            administrator,
            ...(draft && { guestState: "Draft" as const }),
          },
          select: { id: true, ticket: { select: { ownerId: true } } },
        });
        if (administrator)
          await tx.auditLog.create({
            data: {
              actorUserId: req.authUser!.id,
              action: reply.ticket.ownerId
                ? "support.reply"
                : draft
                  ? "support.guest_draft"
                  : "support.internal_note",
              entityType: "SupportTicket",
              entityId: reference,
            },
          });
        const ownerId = reply.ticket.ownerId;
        if (administrator && ownerId && ownerId !== req.authUser!.id)
          await stageNotification(
            tx,
            "ticketStaffReply",
            reply.id,
            { userId: ownerId },
            reference,
          );
        if (!administrator)
          await stageNotification(
            tx,
            "ticketOwnerReply",
            reply.id,
            { admins: true, excludeUserId: req.authUser!.id },
            reference,
          );
      });
      res.json({
        success: true,
        requestId: req.requestId,
        data: { reference },
      });
    }),
  );
  if (administrator)
    supportRouter.post(
      "/:reference/guest-outcome",
      limitSupportWrites,
      route(async (req, res) => {
        const reference = ticketReference.parse(req.params.reference);
        const { replyId, outcome } = guestOutcome.parse(req.body);
        await prisma.$transaction(async (tx) => {
          const ticket = await tx.supportTicket.updateMany({
            where: {
              reference,
              ownerId: null,
              status: { in: ["Open", "InProgress"] },
            },
            data: { updatedAt: new Date() },
          });
          if (!ticket.count) throw fail(404, "Active guest ticket not found");
          const changed = await tx.supportReply.updateMany({
            where: {
              id: replyId,
              reference,
              administrator: true,
              guestState: {
                in: outcome === "Failed" ? ["Draft"] : ["Draft", "Failed"],
              },
            },
            data: { guestState: outcome, guestRecordedAt: new Date() },
          });
          if (!changed.count)
            throw fail(
              409,
              "Reload the guest draft before recording an outcome.",
            );
          await tx.auditLog.create({
            data: {
              actorUserId: req.authUser!.id,
              action:
                outcome === "StaffConfirmed"
                  ? "support.manual_send_confirmed"
                  : "support.manual_send_failed",
              entityType: "SupportTicket",
              entityId: reference,
              metadata: { replyId },
            },
          });
        });
        res.json({
          success: true,
          requestId: req.requestId,
          data: { reference },
        });
      }),
    );
  supportRouter.patch(
    "/:reference",
    requireRole("admin"),
    route(async (req, res) => {
      if (!administrator) throw fail(404, "Ticket not found");
      const reference = ticketReference.parse(req.params.reference);
      const change = supportChange.parse(req.body);
      await prisma.$transaction(async (tx) => {
        const [before] = await tx.$queryRaw<
          { status: SupportStatus; ownerId: string | null }[]
        >`
          SELECT status, "ownerId" FROM "SupportTicket" WHERE reference = ${reference} FOR UPDATE
        `;
        if (!before) throw fail(404, "Ticket not found");
        await tx.supportTicket.update({ where: { reference }, data: change });
        if (change.status)
          await tx.supportTicket.updateMany({
            where: {
              reference,
              ...(["Resolved", "Closed"].includes(change.status) && {
                resolvedAt: null,
              }),
            },
            data: {
              resolvedAt: ["Resolved", "Closed"].includes(change.status)
                ? new Date()
                : null,
            },
          });
        const audit = await tx.auditLog.create({
          data: {
            actorUserId: req.authUser!.id,
            action: "support.update",
            entityType: "SupportTicket",
            entityId: reference,
            metadata: change,
          },
        });
        if (
          before.ownerId &&
          before.ownerId !== req.authUser!.id &&
          change.status &&
          change.status !== before.status
        )
          await stageNotification(
            tx,
            "ticketStatusChanged",
            audit.id,
            { userId: before.ownerId },
            reference,
          );
      });
      res.json({
        success: true,
        requestId: req.requestId,
        data: { reference },
      });
    }),
  );

  return supportRouter;
}
