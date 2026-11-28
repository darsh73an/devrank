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
    return mutate(tx, profile.id, userId);
  });
}
