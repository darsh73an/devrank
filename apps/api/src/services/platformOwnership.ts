import { PLATFORM_VERIFICATION_INSTRUCTIONS } from "@devrank/contracts";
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
      ? // Existing LeetCode challenges remain valid until expiry. New ones are disabled.
        (account.platform === "leetcode" ||
          Object.hasOwn(
            PLATFORM_VERIFICATION_INSTRUCTIONS,
            account.platform,
          )) &&
        account.proofExpiresAt &&
        account.proofExpiresAt.getTime() > now
      : (account.platform === "github" || account.platform === "gitlab") &&
        account.proofSource === "clerk" &&
        account.providerId?.trim() &&
        (account.platform !== "gitlab" ||
          /^[1-9]\d*$/.test(account.providerId))),
  );
}
