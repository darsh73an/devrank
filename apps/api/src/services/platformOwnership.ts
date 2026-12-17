import type { PlatformAccount } from "../generated/prisma/client";

type Ownership = Pick<
  PlatformAccount,
  | "platform"
  | "proofId"
  | "proofSource"
  | "providerId"
  | "proofExpiresAt"
  | "isVerified"
  | "verifiedAt"
>;

export function hasDirectOwnership(account: Ownership, now = Date.now()) {
  return Boolean(
    account.isVerified &&
    account.proofId &&
    account.verifiedAt &&
    (account.proofSource === "challenge"
      ? account.proofExpiresAt && account.proofExpiresAt.getTime() > now
      : account.platform === "github" &&
        account.proofSource === "clerk" &&
        account.providerId?.trim()),
  );
}
