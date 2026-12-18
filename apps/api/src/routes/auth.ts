import { ConsentPurposeSchema } from "@devrank/contracts";
import { lockCandidateProfile } from "../services/candidateProfiles";
import { updateCandidateConsents } from "../services/candidateConsents";
import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
  AcceptRecruiterInvitationSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import { limitRecruiterWrites } from "../middleware/recruiterRateLimit";
import { requireAuth } from "../middleware/auth";
import {
  linkPlatformAccount,
  platformWriteError,
} from "../services/platformAccounts";
import { PlatformError } from "../services/platformErrors";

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
            onboardingStep: user.candidateProfile.onboardingStep,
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
  router.post(
    "/invitations/accept",
    auth,
    limitRecruiterWrites,
    async (req, res, next) => {
      try {
        const input = AcceptRecruiterInvitationSchema.parse(req.body);
        const authUser = req.authUser!;
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${authUser.id} FOR UPDATE`;
          const persisted = await tx.user.findUniqueOrThrow({
            where: { id: authUser.id },
          });
          if (persisted.role !== "candidate")
            throw Object.assign(
              new Error("This account already has workspace access"),
              { status: 409 },
            );
          const invitation = await tx.recruiterInvitation.findUnique({
            where: { token: input.token },
            include: { application: true },
          });
          if (
            !invitation ||
            (invitation.application &&
              (invitation.application.status !== "Approved" ||
                invitation.application.userId !== authUser.id)) ||
            invitation.acceptedAt ||
            invitation.expiresAt <= new Date()
          )
            throw Object.assign(
              new Error("Invitation is invalid, expired, or already used"),
              { status: 403 },
            );
          if (
            !authUser.email ||
            authUser.email.toLowerCase() !== persisted.email?.toLowerCase() ||
            invitation.email.toLowerCase() !==
              (persisted.email ?? "").toLowerCase()
          )
            throw Object.assign(new Error("Invitation email does not match"), {
              status: 403,
            });
          const profile = await lockCandidateProfile(tx, authUser.id);
          if (profile) {
            await updateCandidateConsents(
              tx,
              profile.id,
              authUser.id,
              ConsentPurposeSchema.options.map((purpose) => ({
                purpose,
                granted: false,
              })),
            );
            await tx.candidateProfile.update({
              where: { id: profile.id },
              data: {
                openToWork: false,
                publicProfileId: null,
                publicProfileConsentAt: null,
                githubDisconnected: true,
              },
            });
          }
          const acceptedAt = new Date();
          const { count } = await tx.recruiterInvitation.updateMany({
            where: {
              id: invitation.id,
              token: input.token,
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
            data: {
              userId: authUser.id,
              companyName: invitation.companyName,
              title: input.title,
            },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: authUser.id,
              action: "auth.recruiter_invitation_accepted",
              entityType: "User",
              entityId: authUser.id,
              metadata: { role: "recruiter", invitationId: invitation.id },
            },
          });
        });
        res.json(success(req, await getMe(authUser.id)));
      } catch (error) {
        next(error);
      }
    },
  );
  router.post("/developer", auth, async (req, res, next) => {
    try {
      const authUser = req.authUser!;
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${authUser.id} FOR UPDATE`;
        const user = await tx.user.findUniqueOrThrow({
          where: { id: authUser.id },
          include: { candidateProfile: true },
        });
        if (user.role !== "candidate")
          throw Object.assign(new Error("Developer account required"), {
            status: 403,
          });
        if (user.candidateProfile) return;
        const profile = await tx.candidateProfile.upsert({
          where: { userId: authUser.id },
          create: { userId: authUser.id },
          update: {},
        });
        let githubAutoVerified = false;
        if (authUser.verifiedGithubHandle) {
          const input = {
            platform: "github" as const,
            handle: authUser.verifiedGithubHandle,
          };
          try {
            const account = await linkPlatformAccount(
              tx,
              profile.id,
              input,
              authUser.verifiedGithubHandle,
              authUser.githubProviderId,
            );
            githubAutoVerified = account.isVerified;
          } catch (error) {
            if (
              !(error instanceof PlatformError) ||
              error.reason !== "duplicate_account"
            )
              throw error;
            await linkPlatformAccount(tx, profile.id, input);
          }
        }
        await tx.auditLog.create({
          data: {
            actorUserId: authUser.id,
            action: "auth.developer_onboarded",
            entityType: "User",
            entityId: authUser.id,
            metadata: {
              role: "candidate",
              githubAutoVerified,
            },
          },
        });
      });
      res.json(success(req, await getMe(authUser.id)));
    } catch (error) {
      next(platformWriteError(error));
    }
  });
  return router;
}

export const authRouter = createAuthRouter();
