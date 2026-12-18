import { Router, type RequestHandler } from "express";
import {
  ApplicationStatusSchema,
  ApplicationSummarySchema,
  RecruiterApplicationInputSchema,
  ApplicationReviewSchema,
  AdminApplicationSchema,
  IdSchema,
  PaginationQuerySchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { RecruiterApplication } from "../generated/prisma/client";
import { requireAuth, requireRole } from "../middleware/auth";
import { limitRecruiterWrites } from "../middleware/recruiterRateLimit";
import { stageNotification } from "../services/notifications";
import {
  issueInvitation,
  cancelApplications,
} from "../services/recruiterInvitations";

const entityType = "RecruiterApplication";
function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}
function summary(row: RecruiterApplication) {
  const { companyName, fullName } = RecruiterApplicationInputSchema.parse(
    row.details,
  );
  return ApplicationSummarySchema.parse({
    ...row,
    cancelled: row.status === "Rejected" && !row.reviewedAt,
    companyName,
    fullName,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  });
}

export function createApplicantRouter(auth: RequestHandler = requireAuth) {
  const router = Router();
  router.use(auth);
  router.get("/me", async (req, res, next) => {
    try {
      const row = await prisma.recruiterApplication.findFirst({
        where: { userId: req.authUser!.id },
        orderBy: { createdAt: "desc" },
        include: {
          invitation: { select: { acceptedAt: true, expiresAt: true } },
        },
      });
      res.json({
        success: true,
        data: row
          ? {
              ...summary(row),
              ...(row.status === "Approved" && {
                invitationState: row.invitation?.acceptedAt
                  ? "accepted"
                  : !row.invitation
                    ? "revoked"
                    : row.invitation.expiresAt <= new Date()
                      ? "expired"
                      : "active",
              }),
            }
          : null,
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/:id/cancel",
    requireRole("candidate"),
    limitRecruiterWrites,
    async (req, res, next) => {
      try {
        const id = IdSchema.parse(req.params.id),
          userId = req.authUser!.id;
        const row = await prisma.$transaction(async (tx) => {
          const [owner] =
            (await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} AND role='candidate' FOR UPDATE`) as {
              id: string;
            }[];
          if (!owner || !(await cancelApplications(tx, userId, id)))
            fail(404, "Active application not found.");
          return tx.recruiterApplication.findUniqueOrThrow({ where: { id } });
        });
        res.json({
          success: true,
          data: summary(row),
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );
  router.post(
    "/",
    requireRole("candidate"),
    limitRecruiterWrites,
    async (req, res, next) => {
      try {
        const details = RecruiterApplicationInputSchema.parse(req.body);
        const actor = req.authUser!;
        const row = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.id} FOR UPDATE`;
          const user = await tx.user.findUniqueOrThrow({
            where: { id: actor.id },
          });
          if (
            user.role !== "candidate" ||
            !user.email ||
            user.email !== actor.email
          )
            fail(403, "Sign in with a verified developer account email.");
          if (
            await tx.recruiterApplication.count({
              where: {
                userId: user.id,
                status: { in: ["Pending", "Approved"] },
              },
            })
          )
            fail(409, "You already have an active recruiter application.");
          const application = await tx.recruiterApplication.create({
            data: { userId: user.id, email: user.email, details },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: user.id,
              entityType,
              entityId: application.id,
              action: "recruiter.application_submitted",
            },
          });
          await stageNotification(
            tx,
            "applicationSubmitted",
            application.id,
            { admins: true },
            application.id,
          );
          return application;
        });
        res.status(201).json({
          success: true,
          data: summary(row),
          requestId: req.requestId,
        });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

// Mounted behind the admin router's authentication, onboarding and role guards.
export function createApplicationReviewRouter() {
  const router = Router();
  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, status } = PaginationQuerySchema.extend({
        status: ApplicationStatusSchema.optional(),
      }).parse(req.query);
      const rows = await prisma.recruiterApplication.findMany({
        where: { status },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });
      res.json({
        success: true,
        data: {
          items: rows.slice(0, limit).map(summary),
          hasMore: rows.length > limit,
        },
        requestId: req.requestId,
      });
    } catch (error) {
      next(error);
    }
  });
  router.get("/:id", async (req, res, next) => {
    try {
      const id = IdSchema.parse(req.params.id);
      const row = await prisma.recruiterApplication.findUnique({
        where: { id },
        include: { invitation: true },
      });
      if (!row) fail(404, "Application not found.");
      const history = await prisma.auditLog.findMany({
        where: { entityType, entityId: id },
        orderBy: { createdAt: "asc" },
        select: { action: true, createdAt: true, actorUserId: true },
      });
      const data = AdminApplicationSchema.parse({
        ...summary(row),
        details: row.details,
        reviewNote: row.reviewNote,
        history: history.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        })),
        invitation: row.invitation && {
          ...row.invitation,
          createdAt: row.invitation.createdAt.toISOString(),
          expiresAt: row.invitation.expiresAt.toISOString(),
          acceptedAt: row.invitation.acceptedAt?.toISOString() ?? null,
        },
      });
      res.json({ success: true, data, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });
  router.post("/:id/review", limitRecruiterWrites, async (req, res, next) => {
    try {
      const id = IdSchema.parse(req.params.id);
      const decision = ApplicationReviewSchema.parse(req.body);
      const actorUserId = req.authUser!.id;
      const result = await prisma.$transaction(async (tx) => {
        const changed = await tx.recruiterApplication.updateMany({
          where: { id, status: "Pending" },
          data: {
            status: decision.status,
            reviewedAt: new Date(),
            reviewNote: decision.status === "Rejected" ? decision.reason : null,
          },
        });
        if (!changed.count)
          fail(409, "This application is no longer pending or is unavailable.");
        const row = await tx.recruiterApplication.findUniqueOrThrow({
          where: { id },
        });
        if (decision.status === "Approved") {
          const owner = await tx.user.findFirst({
            where: { id: row.userId, role: "candidate", email: row.email },
            select: { id: true },
          });
          if (!owner)
            fail(
              409,
              "The applicant must reapply with a current verified email.",
            );
          const { companyName } = RecruiterApplicationInputSchema.parse(
            row.details,
          );
          await issueInvitation(
            tx,
            actorUserId,
            row.email,
            companyName,
            7,
            id,
            row.userId,
          );
        }
        await tx.auditLog.create({
          data: {
            actorUserId,
            entityType,
            entityId: id,
            action:
              decision.status === "Approved"
                ? "admin.application_approved"
                : "admin.application_rejected",
          },
        });
        await stageNotification(
          tx,
          decision.status === "Approved"
            ? "applicationApproved"
            : "applicationRejected",
          row.id,
          { userId: row.userId },
        );
        return summary(row);
      });
      res.json({ success: true, data: result, requestId: req.requestId });
    } catch (error) {
      next(error);
    }
  });
  return router;
}
