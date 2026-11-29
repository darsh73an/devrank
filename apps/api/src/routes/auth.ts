import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
  SelectUserRoleSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import { linkPlatformAccount } from "../services/platformAccounts";

export function createAuthRouter(auth: RequestHandler = requireAuth) {
  const router = Router();
  async function getMe(userId: string) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { candidateProfile: true, recruiterProfile: true },
    });
    return AuthMeResponseSchema.parse({
      id: user.id,
      clerkUserId: user.clerkUserId,
      email: user.email,
      name: user.name,
      role: user.role,
      onboardingComplete:
        user.role === "candidate"
          ? Boolean(user.candidateProfile)
          : user.role === "recruiter"
            ? Boolean(user.recruiterProfile)
            : true,
      candidateProfile: user.candidateProfile
        ? {
            id: user.candidateProfile.id,
            targetRole: user.candidateProfile.targetRole,
            experienceLevel: user.candidateProfile.experienceLevel,
            collectionStatus: user.candidateProfile.collectionStatus,
          }
        : null,
      recruiterProfile: user.recruiterProfile
        ? {
            id: user.recruiterProfile.id,
            companyName: user.recruiterProfile.companyName,
            title: user.recruiterProfile.title,
          }
        : null,
    });
  }
  function success(req: Express.Request, data: unknown) {
    return ApiSuccessResponseSchema(AuthMeResponseSchema).parse({
      success: true,
      data,
      requestId: req.requestId,
    });
  }
  router.get("/me", auth, async (req, res, next) => {
    try {
      res.json(success(req, await getMe(req.authUser!.id)));
    } catch (error) {
      next(error);
    }
  });
  router.post("/role", auth, async (req, res, next) => {
    try {
      const input = SelectUserRoleSchema.parse(req.body);
      const authUser = req.authUser!;
      if (authUser.role === "admin")
        throw Object.assign(
          new Error("Admins cannot self-assign another role"),
          {
            status: 403,
          },
        );
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${authUser.id} FOR UPDATE`;
        const persisted = await tx.user.findUniqueOrThrow({
          where: { id: authUser.id },
          include: { candidateProfile: true, recruiterProfile: true },
        });
        if (
          authUser.onboardingComplete ||
          authUser.role !== "candidate" ||
          persisted.role !== "candidate" ||
          persisted.candidateProfile !== null ||
          persisted.recruiterProfile !== null
        )
          throw Object.assign(new Error("Role selection is already complete"), {
            status: 409,
          });
        if (input.role === "recruiter") {
          if (!input.invitationToken)
            throw Object.assign(
              new Error("A recruiter invitation is required"),
              {
                status: 400,
              },
            );
          const invitation = await tx.recruiterInvitation.findUnique({
            where: { token: input.invitationToken },
          });
          if (
            !invitation ||
            invitation.acceptedAt ||
            invitation.expiresAt <= new Date()
          )
            throw Object.assign(
              new Error("Invitation is invalid, expired, or already used"),
              { status: 403 },
            );
          if (
            invitation.email.toLowerCase() !==
            (persisted.email ?? "").toLowerCase()
          )
            throw Object.assign(new Error("Invitation email does not match"), {
              status: 403,
            });
          const acceptedAt = new Date();
          const { count } = await tx.recruiterInvitation.updateMany({
            where: {
              id: invitation.id,
              acceptedAt: null,
              expiresAt: { gt: acceptedAt },
            },
            data: { acceptedAt },
          });
          if (!count) {
            throw Object.assign(
              new Error("Invitation is invalid, expired, or already used"),
              { status: 403 },
            );
          }
          await tx.user.update({
            where: { id: authUser.id },
            data: { role: "recruiter" },
          });
          await tx.recruiterProfile.create({
            data: { userId: authUser.id, companyName: invitation.companyName },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: authUser.id,
              action: "auth.role_selected",
              entityType: "User",
              entityId: authUser.id,
              metadata: { role: "recruiter", invitationId: invitation.id },
            },
          });
        } else {
          await tx.user.update({
            where: { id: authUser.id },
            data: { role: "candidate" },
          });
          const profile = await tx.candidateProfile.upsert({
            where: { userId: authUser.id },
            create: { userId: authUser.id },
            update: {},
          });
          if (authUser.verifiedGithubHandle)
            await linkPlatformAccount(
              tx,
              profile.id,
              {
                platform: "github",
                handle: authUser.verifiedGithubHandle,
              },
              authUser.verifiedGithubHandle,
            );
          await tx.auditLog.create({
            data: {
              actorUserId: authUser.id,
              action: "auth.role_selected",
              entityType: "User",
              entityId: authUser.id,
              metadata: {
                role: "candidate",
                githubAutoVerified: Boolean(authUser.verifiedGithubHandle),
              },
            },
          });
        }
      });
      res.json(success(req, await getMe(authUser.id)));
    } catch (error) {
      next(error);
    }
  });
  return router;
}

export const authRouter = createAuthRouter();
