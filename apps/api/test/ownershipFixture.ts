import { randomUUID } from "node:crypto";
import { prisma } from "../src/db";

export async function attributedGithub(candidateProfileId: string) {
  const proof = {
    isVerified: true,
    verifiedAt: new Date(0),
    proofSource: "clerk",
    providerId: randomUUID(),
    proofId: randomUUID(),
  };
  const platform = "github";
  const handle = `fixture-${randomUUID().slice(0, 12)}`;
  const account = await prisma.platformAccount.upsert({
    where: { candidateProfileId_platform: { candidateProfileId, platform } },
    create: { candidateProfileId, platform, handle, ...proof },
    update: {},
  });
  return {
    status: "attributed" as const,
    bindings: [
      {
        accountId: account.id,
        platform,
        handle: account.handle,
        proofId: account.proofId!,
      },
    ],
  };
}
