import { randomBytes } from "node:crypto";
import { stageNotification } from "./notifications";
import type { Prisma } from "../generated/prisma/client";

export async function issueInvitation(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  email: string,
  companyName: string,
  expiresInDays: number,
  applicationId: string,
  applicantUserId: string,
) {
  const createdAt = new Date();
  const invitation = await tx.recruiterInvitation.create({
    data: {
      email,
      companyName,
      applicationId,
      invitedByUserId: actorUserId,
      token: randomBytes(24).toString("hex"),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + expiresInDays * 86400000),
    },
  });
  await tx.auditLog.create({
    data: {
      actorUserId,
      action: "admin.recruiter_invitation_created",
      entityType: "RecruiterInvitation",
      entityId: invitation.id,
    },
  });
  await stageNotification(tx, "invitationAvailable", invitation.id, {
    userId: applicantUserId,
  });
  return invitation;
}
