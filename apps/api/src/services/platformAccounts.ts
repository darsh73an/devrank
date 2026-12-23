import { randomUUID } from "node:crypto";
import {
  type CollectionMethod,
  type LinkPlatformAccount,
  type Platform,
  platformCapabilities,
} from "@devrank/contracts";
import { Prisma, type PlatformAccount } from "../generated/prisma/client";
import { duplicatePlatformAccount } from "./platformErrors";
import { stageNotification } from "./notifications";
import { hasDirectOwnership } from "./platformOwnership";
import { normalizePlatformAccount } from "./platformNormalizer";

export function platformCollectionMethod(
  platform: Platform,
  hasManualStats: boolean,
  authorizedLeetCode = false,
): CollectionMethod {
  if (
    platformCapabilities(authorizedLeetCode)[platform].automaticMetrics ===
    "unavailable"
  )
    return "manual_entry";
  return hasManualStats ? "hybrid" : "auto_fetched";
}

export async function requireAvailablePlatformHandle(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  platform: Platform,
  handle: string,
  providerId?: string,
) {
  const identity = providerId
    ? Prisma.sql`OR "providerId" = ${providerId}`
    : Prisma.empty;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${platform} || ':handle:' || lower(${handle}), 0))`;
  if (providerId)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${platform} || ':id:' || ${providerId}, 0))`;
  const claim = Prisma.sql`
    "platform" = ${platform}::"Platform" AND "isVerified"
      AND "candidateProfileId" <> ${candidateProfileId}
      AND (lower("handle") = lower(${handle}) ${identity})
  `;
  await tx.$executeRaw`
    UPDATE "PlatformAccount" SET "isVerified" = false
    WHERE ${claim} AND "proofExpiresAt" <= CURRENT_TIMESTAMP
  `;
  const [duplicate] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "PlatformAccount" WHERE ${claim} LIMIT 1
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
      [
        "PlatformAccount_verified_platform_handle_key",
        "PlatformAccount_verified_provider_id_key",
      ].includes(
        (adapterError.cause as { constraint?: { index?: string } } | undefined)
          ?.constraint?.index ?? "",
      )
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
  verifiedProviderHandle?: string,
  providerId?: string,
  authorizedLeetCode = false,
  clerkExternalAccountId?: string,
) {
  const { platform } = input;
  const { handle, profileUrl } = normalizePlatformAccount(
    platform,
    input.handle,
    input.profileUrl,
  );
  const where = {
    candidateProfileId_platform: { candidateProfileId, platform },
  };
  const existing = await tx.platformAccount.findUnique({ where });
  const sameHandle = existing?.handle.toLowerCase() === handle.toLowerCase();
  const oauthVerified =
    (platform === "github" ||
      (platform === "gitlab" && !!clerkExternalAccountId)) &&
    Boolean(providerId?.trim()) &&
    verifiedProviderHandle?.toLowerCase() === handle.toLowerCase();
  const existingVerified = !!existing && hasDirectOwnership(existing);
  const retainProof =
    sameHandle &&
    existingVerified &&
    (platform === "gitlab"
      ? oauthVerified &&
        existing.providerId === providerId &&
        existing.clerkExternalAccountId === clerkExternalAccountId
      : !oauthVerified ||
        existing.proofSource === "challenge" ||
        existing.providerId === providerId);
  const newProof = oauthVerified && !retainProof;
  if (newProof)
    await requireAvailablePlatformHandle(
      tx,
      candidateProfileId,
      platform,
      handle,
      providerId,
    );
  const manualStats =
    input.manualStats ?? (sameHandle ? undefined : Prisma.DbNull);
  const proofChanged =
    !sameHandle || newProof || (existingVerified && !retainProof);
  const state = {
    ...(proofChanged
      ? {
          proofSource: newProof ? "clerk" : null,
          providerId: newProof ? providerId : null,
          clerkExternalAccountId:
            newProof && platform === "gitlab" ? clerkExternalAccountId : null,
          proofId: newProof ? randomUUID() : null,
          proofExpiresAt: null,
          ownershipEndedAt: newProof
            ? null
            : existing?.proofId
              ? new Date()
              : null,
          crossReferencedAt: null,
        }
      : {}),
    handle,
    profileUrl,
    manualStats,
    collectionMethod: platformCollectionMethod(
      platform,
      input.manualStats !== undefined ||
        (sameHandle && existing.manualStats !== null),
      authorizedLeetCode,
    ),
    isVerified: newProof || retainProof,
    verifiedAt: newProof ? new Date() : sameHandle ? existing.verifiedAt : null,
    verificationToken:
      sameHandle && !oauthVerified ? existing.verificationToken : null,
    verificationExpiresAt:
      sameHandle && !oauthVerified ? existing.verificationExpiresAt : null,
    lastSyncedAt:
      sameHandle && (platform !== "gitlab" || !proofChanged)
        ? existing.lastSyncedAt
        : null,
  };
  const account = await tx.platformAccount.upsert({
    where,
    create: { candidateProfileId, platform, ...state },
    update: state,
  });
  if (account.isVerified && (!existingVerified || !sameHandle)) {
    await stageNotification(
      tx,
      "platformVerified",
      account.id + ":" + account.updatedAt.toISOString(),
      { candidateProfileId },
    );
  } else if (existingVerified && !account.isVerified) {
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
  const isVerified = hasDirectOwnership(account);
  return {
    ...account,
    isVerified,
    ownershipStatus: isVerified
      ? "verified"
      : account.proofExpiresAt && account.proofExpiresAt.getTime() <= Date.now()
        ? "expired"
        : account.ownershipEndedAt
          ? account.proofId
            ? "revoked"
            : "reverification_required"
          : account.isVerified || account.verifiedAt
            ? "reverification_required"
            : account.crossReferencedAt
              ? "cross_referenced"
              : "linked",
    ownershipExpiresAt: account.proofExpiresAt?.toISOString() ?? null,
    crossReferencedAt: account.crossReferencedAt?.toISOString() ?? null,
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
