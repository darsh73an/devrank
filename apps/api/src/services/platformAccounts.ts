import {
  type CollectionMethod,
  type LinkPlatformAccount,
  type Platform,
  PLATFORM_METADATA,
} from "@devrank/contracts";
import { Prisma, type PlatformAccount } from "../generated/prisma/client";
import { duplicatePlatformAccount } from "./platformErrors";
import { stageNotification } from "./notifications";
import { normalizePlatformAccount } from "./platformNormalizer";

export function platformCollectionMethod(
  platform: Platform,
  hasManualStats: boolean,
): CollectionMethod {
  const method = PLATFORM_METADATA[platform].defaultCollectionMethod;
  return method === "auto_fetched" && hasManualStats ? "hybrid" : method;
}

export async function requireAvailablePlatformHandle(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  platform: Platform,
  handle: string,
) {
  const [duplicate] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "PlatformAccount"
    WHERE "platform" = ${platform}::"Platform" AND lower("handle") = lower(${handle})
      AND "isVerified" AND "candidateProfileId" <> ${candidateProfileId}
    LIMIT 1
  `;
  if (duplicate) throw duplicatePlatformAccount();
}

export function platformWriteError(error: unknown) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    // The partial expression index reports its name through the PostgreSQL adapter.
    const adapterError = error.meta?.driverAdapterError;
    if (
      adapterError &&
      typeof adapterError === "object" &&
      "cause" in adapterError &&
      (adapterError.cause as { constraint?: { index?: string } } | undefined)
        ?.constraint?.index === "PlatformAccount_verified_platform_handle_key"
    ) {
      return duplicatePlatformAccount();
    }
  }
  return error;
}

export async function linkPlatformAccount(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  input: LinkPlatformAccount,
  verifiedGithubHandle?: string,
  githubProviderId?: string,
) {
  const { platform } = input;
  const { handle, profileUrl } = normalizePlatformAccount(
    platform,
    input.handle,
    input.profileUrl,
  );
  await requireAvailablePlatformHandle(
    tx,
    candidateProfileId,
    platform,
    handle,
  );

  const where = {
    candidateProfileId_platform: { candidateProfileId, platform },
  };
  const existing = await tx.platformAccount.findUnique({ where });
  const sameHandle = existing?.handle.toLowerCase() === handle.toLowerCase();
  const oauthVerified =
    platform === "github" &&
    verifiedGithubHandle?.toLowerCase() === handle.toLowerCase();
  const manualStats =
    input.manualStats ?? (sameHandle ? undefined : Prisma.DbNull);
  const state = {
    ...(oauthVerified && {
      proofSource: "clerk",
      providerId: githubProviderId ?? null,
    }),
    handle,
    profileUrl,
    manualStats,
    collectionMethod: platformCollectionMethod(
      platform,
      input.manualStats !== undefined ||
        (sameHandle && existing.manualStats !== null),
    ),
    isVerified: oauthVerified || (sameHandle && existing.isVerified),
    verifiedAt:
      (sameHandle ? existing.verifiedAt : null) ??
      (oauthVerified ? new Date() : null),
    verificationToken:
      sameHandle && !oauthVerified ? existing.verificationToken : null,
    verificationExpiresAt:
      sameHandle && !oauthVerified ? existing.verificationExpiresAt : null,
    lastSyncedAt: sameHandle ? existing.lastSyncedAt : null,
  };
  const account = await tx.platformAccount.upsert({
    where,
    create: { candidateProfileId, platform, ...state },
    update: state,
  });
  if (account.isVerified && (!existing?.isVerified || !sameHandle)) {
    await stageNotification(
      tx,
      "platformVerified",
      account.id + ":" + account.updatedAt.toISOString(),
      { candidateProfileId },
    );
  } else if (existing?.isVerified && !account.isVerified) {
    await stageNotification(
      tx,
      "platformVerificationRemoved",
      account.id + ":" + account.updatedAt.toISOString(),
      { candidateProfileId },
    );
  }
  return account;
}

export function serializePlatformAccount(account: PlatformAccount) {
  return {
    ...account,
    verifiedAt: account.verifiedAt?.toISOString() ?? null,
    verificationExpiresAt: account.verificationExpiresAt?.toISOString() ?? null,
    lastSyncedAt: account.lastSyncedAt?.toISOString() ?? null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export function auditAccount(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  account: { id: string; platform: string },
  action: string,
) {
  return tx.auditLog.create({
    data: {
      actorUserId,
      action,
      entityType: "PlatformAccount",
      entityId: account.id,
      metadata: { platform: account.platform },
    },
  });
}
