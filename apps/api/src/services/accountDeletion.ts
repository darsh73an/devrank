import { createHash } from "node:crypto";
import type { Prisma } from "../generated/prisma/client";

export function deletionKey(subject: string) {
  return "deleted:" + createHash("sha256").update(subject).digest("hex");
}

// Run under the Clerk subject lock. Lock the owner before enumerating children
// so a concurrent support submission cannot become an orphan via SET NULL.
export async function eraseAccount(
  tx: Prisma.TransactionClient,
  subject: string,
) {
  const [owner] = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "User" WHERE "clerkUserId"=${subject} FOR UPDATE`;
  if (!owner) return;
  const userId = owner.id;
  const tickets = await tx.$queryRaw<
    { reference: string }[]
  >`DELETE FROM "SupportTicket" WHERE "ownerId"=${userId} RETURNING reference`;
  const applications = await tx.recruiterApplication.findMany({
    where: { userId },
    select: { id: true, invitation: { select: { id: true } } },
  });
  const references = [
    ...tickets.map((t) => t.reference),
    ...applications.map((a) => a.id),
  ];
  const where = { reference: { in: references } };
  await tx.notificationRecovery.deleteMany({ where });
  await tx.notificationOutbox.deleteMany({ where });
  await tx.notification.deleteMany({
    where: {
      OR: references.map((reference) => ({
        destination: { endsWith: reference },
      })),
    },
  });
  await tx.$queryRaw`SELECT id FROM "CandidateProfile" WHERE "userId"=${userId} FOR UPDATE`;
  const profile = await tx.candidateProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      pipelineEntries: { select: { id: true } },
      collectionRuns: { select: { id: true } },
    },
  });
  const ids = [
    userId,
    ...references,
    ...applications.flatMap((a) => (a.invitation ? [a.invitation.id] : [])),
  ];
  if (profile)
    ids.push(
      profile.id,
      ...profile.pipelineEntries.map((e) => e.id),
      ...profile.collectionRuns.map((r) => r.id),
    );
  // Keep the installation closed to another bootstrap after account erasure.
  await tx.auditLog.updateMany({
    where: { action: "admin.bootstrap", entityId: userId },
    data: { entityId: "removed" },
  });
  await tx.auditLog.deleteMany({
    where: { OR: [{ actorUserId: userId }, { entityId: { in: ids } }] },
  });
  await tx.user.delete({ where: { id: userId } });
  await tx.auditLog.create({
    data: {
      action: "auth.user_deleted",
      entityType: "User",
      entityId: "removed",
    },
  });
}
