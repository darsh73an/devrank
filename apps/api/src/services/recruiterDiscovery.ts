import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";

/** Resolve visibility from PostgreSQL, including when rechecking previously selected IDs. */
export async function findDiscoverableCandidateIds(
  candidateProfileIds?: readonly string[],
) {
  if (candidateProfileIds?.length === 0) return [];

  const ids = candidateProfileIds
    ? Prisma.sql`AND profile."id" IN (${Prisma.join(candidateProfileIds)})`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT profile."id"
    FROM "CandidateProfile" profile
    JOIN "User" owner ON owner."id" = profile."userId"
    WHERE owner."role" = 'candidate'
      AND (
        SELECT consent."granted"
        FROM "CandidateConsent" consent
        WHERE consent."candidateProfileId" = profile."id"
          AND consent."purpose" = 'recruiter_discovery'
        ORDER BY consent."updatedAt" DESC, consent."createdAt" DESC, consent."id" DESC
        LIMIT 1
      ) IS TRUE
      ${ids}
    ORDER BY profile."id"
  `;
  return rows.map(({ id }) => id);
}
