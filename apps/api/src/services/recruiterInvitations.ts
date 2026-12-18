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

// The caller holds the user row lock. A rejected application with no review
// timestamp is a cancellation, never a staff decision.
export async function cancelApplications(
  tx: Prisma.TransactionClient,
  userId: string,
  applicationId?: string,
) {
  const rows = await tx.recruiterApplication.updateManyAndReturn({
    where: {
      id: applicationId,
      userId,
      status: { in: ["Pending", "Approved"] },
      OR: [{ invitation: null }, { invitation: { acceptedAt: null } }],
    },
    data: { status: "Rejected", reviewedAt: null, reviewNote: null },
    select: { id: true },
  });
  for (const { id } of rows) {
    await tx.recruiterInvitation.deleteMany({
      where: { applicationId: id, acceptedAt: null },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        entityType: "RecruiterApplication",
        entityId: id,
        action: applicationId
          ? "recruiter.application_cancelled"
          : "auth.application_email_changed",
      },
    });
  }
  return rows.length;
}
