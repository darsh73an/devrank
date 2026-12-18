import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";

export async function lockCandidateProfile(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  // Serialize candidate mutations and coordinate with profile deletion.
  const [profile] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "CandidateProfile" WHERE "userId" = ${userId} FOR UPDATE
  `;
  return profile;
}

/** Serialize third-party reads against profile deletion and consent withdrawal. */
export async function lockCandidateProfileForSharing(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
) {
  const [profile] = await tx.$queryRaw<{ id: string }[]>`
    SELECT profile."id" FROM "CandidateProfile" profile
    JOIN "User" owner ON owner."id" = profile."userId"
    WHERE profile."id" = ${candidateProfileId} AND owner."role" = 'candidate'
    FOR SHARE OF profile
  `;
  return profile;
}

export async function withCandidateProfile<T>(
  userId: string,
  mutate: (
    tx: Prisma.TransactionClient,
    profileId: string,
    userId: string,
  ) => Promise<T>,
) {
  return prisma.$transaction(async (tx) => {
    const profile = await lockCandidateProfile(tx, userId);
    if (!profile)
      throw Object.assign(new Error("Candidate profile not found"), {
        status: 404,
      });
    if (
      !(await tx.user.findFirst({
        where: { id: userId, role: "candidate" },
        select: { id: true },
      }))
    )
      throw Object.assign(new Error("Developer account required"), {
        status: 403,
      });
    return mutate(tx, profile.id, userId);
  });
}
