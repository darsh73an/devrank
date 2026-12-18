import type { Response } from "express";
import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";

export const disclosures = [
  "disclosure.contact_sent",
  "disclosure.resume_sent",
  "disclosure.export_included",
] as const;

// A finished response means the API sent the data, not that a person read it.
// Only named, fully authorized projections may supply IDs here.
export function recordOnFinish(
  res: Response,
  action: (typeof disclosures)[number],
  ids: string[],
) {
  if (!ids.length) return;
  res.once("finish", () => {
    if (res.statusCode !== 200) return;
    void prisma
      .$transaction(async (tx) => {
        const profiles = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "CandidateProfile" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE`;
        if (profiles.length)
          await tx.auditLog.createMany({
            data: profiles.map(({ id }) => ({
              action,
              entityType: "CandidateProfile",
              entityId: id,
            })),
          });
      })
      .catch(() => console.warn("Could not record completed disclosure"));
  });
}
