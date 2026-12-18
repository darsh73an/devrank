import { limitRecruiterWrites } from "../middleware/recruiterRateLimit";
import { issueInvitation } from "../services/recruiterInvitations";
import { createApplicationReviewRouter } from "./recruiterApplications";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import {
  AdminOperationalMetricsSchema,
  AdminRecentFailedRunsSchema,
  ApiSuccessResponseSchema,
  CollectionDeadLetterSchema,
  CollectionRunSchema,
  CreateRecruiterInvitationSchema,
  IdSchema,
  PaginationQuerySchema,
  RecruiterApplicationInputSchema,
  RecruiterInvitationSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { RecruiterInvitation } from "../generated/prisma/client";
import {
  requireAuth,
  requireOnboardingComplete,
  requireRole,
} from "../middleware/auth";
import { readRecentFailedRuns } from "../services/adminMetrics";
import { collectionService } from "../services/collection";

const metricsResponse = ApiSuccessResponseSchema(AdminOperationalMetricsSchema);
const recentFailuresResponse = ApiSuccessResponseSchema(
  AdminRecentFailedRunsSchema,
);
const invitationResponse = ApiSuccessResponseSchema(RecruiterInvitationSchema);
const listResponse = ApiSuccessResponseSchema(
  RecruiterInvitationSchema.array(),
);
const deadLetterResponse = ApiSuccessResponseSchema(
  CollectionDeadLetterSchema.array(),
);
const retryResponse = ApiSuccessResponseSchema(CollectionRunSchema);
const deleteResponse = ApiSuccessResponseSchema(
  z.object({ deleted: z.literal(true), id: IdSchema }),
);

function serializeInvitation(invitation: RecruiterInvitation) {
  return {
    ...invitation,
    expiresAt: invitation.expiresAt.toISOString(),
    acceptedAt: invitation.acceptedAt?.toISOString() ?? null,
    createdAt: invitation.createdAt.toISOString(),
  };
}

export function createAdminRouter(
  auth: RequestHandler = requireAuth,
  collection = collectionService,
) {
  const router = Router();
  const guards = [auth, requireOnboardingComplete, requireRole("admin")];

  router.use(
    "/recruiter-applications",
    ...guards,
    createApplicationReviewRouter(),
  );
  router.get("/metrics", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    try {
      res.json(
        metricsResponse.parse({
          success: true,
          data: await collection.operationalMetrics(),
          requestId: req.requestId,
        }),
      );
    } catch {
      next(new Error("Operational metrics unavailable"));
    }
  });

  router.get("/metrics/failed-runs", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    try {
      res.json(
        recentFailuresResponse.parse({
          success: true,
          data: await readRecentFailedRuns(),
          requestId: req.requestId,
        }),
      );
    } catch {
      next(new Error("Recent failed runs unavailable"));
    }
  });

  router.get("/dlq", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const { page, limit } = PaginationQuerySchema.parse(req.query);
      const { entries, total } = await collection.deadLetters(page, limit);
      res.json(
        deadLetterResponse.parse({
          success: true,
          data: entries,
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/dlq/:jobId/retry", ...guards, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const jobId = IdSchema.parse(req.params.jobId);
      const data = await collection.retry(req.authUser!.id, jobId);
      res.status(202).json(
        retryResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.post(
    "/invitations",
    ...guards,
    limitRecruiterWrites,
    async (req, res, next) => {
      try {
        const { applicationId, expiresInDays } =
          CreateRecruiterInvitationSchema.parse(req.body);
        const actorUserId = req.authUser!.id;
        const response = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "RecruiterApplication" WHERE id = ${applicationId} FOR UPDATE`;
          const row = await tx.recruiterApplication.findUnique({
            where: { id: applicationId },
            include: {
              invitation: true,
              user: { select: { email: true, role: true } },
            },
          });
          if (
            !row ||
            row.status !== "Approved" ||
            row.user.role !== "candidate" ||
            row.user.email !== row.email
          )
            throw Object.assign(
              new Error("An approved application is required."),
              { status: 409 },
            );
          if (row.invitation) {
            const removed = await tx.recruiterInvitation.deleteMany({
              where: {
                id: row.invitation.id,
                expiresAt: { lte: new Date() },
                acceptedAt: null,
              },
            });
            if (!removed.count)
              throw Object.assign(
                new Error("The invitation is active or already accepted."),
                { status: 409 },
              );
          }
          const { companyName } = RecruiterApplicationInputSchema.parse(
            row.details,
          );
          const invitation = await issueInvitation(
            tx,
            actorUserId,
            row.email,
            companyName,
            expiresInDays,
            applicationId,
            row.userId,
          );
          await tx.auditLog.create({
            data: {
              actorUserId,
              action: "admin.invitation_reissued",
              entityType: "RecruiterApplication",
              entityId: applicationId,
            },
          });
          return invitationResponse.parse({
            success: true,
            data: serializeInvitation(invitation),
            requestId: req.requestId,
          });
        });
        res.status(201).json(response);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get("/invitations", ...guards, async (req, res, next) => {
    try {
      const { page, limit } = PaginationQuerySchema.parse(req.query);
      const skip = (page - 1) * limit;
      const [total, invitations] = await prisma.$transaction(
        async (tx) => {
          const total = await tx.recruiterInvitation.count();
          const invitations =
            skip < total
              ? await tx.recruiterInvitation.findMany({
                  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                  skip,
                  take: limit,
                })
              : [];
          return [total, invitations] as const;
        },
        { isolationLevel: "RepeatableRead" },
      );
      res.json(
        listResponse.parse({
          success: true,
          data: invitations.map(serializeInvitation),
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.delete("/invitations/:id", ...guards, async (req, res, next) => {
    try {
      const id = IdSchema.parse(req.params.id);
      await prisma.$transaction(async (tx) => {
        const { count } = await tx.recruiterInvitation.deleteMany({
          where: { id, acceptedAt: null },
        });
        if (!count) {
          const invitation = await tx.recruiterInvitation.findUnique({
            where: { id },
          });
          if (invitation) {
            throw Object.assign(
              new Error("Invitation has already been accepted"),
              { status: 409 },
            );
          }
          throw Object.assign(new Error("Invitation not found"), {
            status: 404,
          });
        }
        await tx.auditLog.create({
          data: {
            actorUserId: req.authUser!.id,
            action: "admin.recruiter_invitation_deleted",
            entityType: "RecruiterInvitation",
            entityId: id,
          },
        });
      });
      res.json(
        deleteResponse.parse({
          success: true,
          data: { deleted: true, id },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export const adminRouter = createAdminRouter();
