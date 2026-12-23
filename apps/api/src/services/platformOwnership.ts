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
    account.platform !== "hackerrank" &&
    account.isVerified &&
    account.proofId &&
    account.verifiedAt &&
    (account.proofSource === "challenge"
      ? account.platform !== "gitlab" &&
        account.proofExpiresAt &&
        account.proofExpiresAt.getTime() > now
      : (account.platform === "github" || account.platform === "gitlab") &&
        account.proofSource === "clerk" &&
        account.providerId?.trim()),
  );
}
