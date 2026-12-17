import {
  PLATFORM_METADATA,
  PlatformSchema,
  type ApiErrorCode,
  type Platform,
  type PlatformErrorReason,
  type PlatformFailure,
} from "@devrank/contracts";

const errorResponses = {
  invalid_handle: [400, "VALIDATION_ERROR"],
  invalid_profile_url: [400, "VALIDATION_ERROR"],
  profile_url_mismatch: [400, "VALIDATION_ERROR"],
  unsupported_platform: [400, "VALIDATION_ERROR"],
  account_not_linked: [404, "NOT_FOUND"],
  duplicate_account: [409, "CONFLICT"],
  already_verified: [409, "CONFLICT"],
  ownership_unavailable: [400, "VALIDATION_ERROR"],
  cross_link_required: [400, "VALIDATION_ERROR"],
  github_verification_required: [403, "FORBIDDEN"],
  challenge_required: [400, "VALIDATION_ERROR"],
  challenge_expired: [400, "VALIDATION_ERROR"],
  challenge_mismatch: [400, "VALIDATION_ERROR"],
  token_not_found: [400, "VALIDATION_ERROR"],
  account_changed: [409, "CONFLICT"],
  profile_unavailable: [404, "NOT_FOUND"],
  upstream_unavailable: [502, "EXTERNAL_SERVICE_ERROR"],
} as const satisfies Record<PlatformErrorReason, [number, ApiErrorCode]>;

export class PlatformError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(
    readonly reason: PlatformErrorReason,
    message: string,
    readonly upstream?: PlatformFailure,
  ) {
    super(message);
    [this.status, this.code] = errorResponses[reason];
  }
}

export function requireSupportedPlatform(input: unknown): Platform {
  const parsed = PlatformSchema.safeParse(input);
  if (!parsed.success) {
    throw new PlatformError(
      "unsupported_platform",
      "DevRank does not support this platform. Choose a platform from the Linked accounts list.",
    );
  }
  return parsed.data;
}

export function accountNotLinked(platform: Platform) {
  return new PlatformError(
    "account_not_linked",
    `Link your ${PLATFORM_METADATA[platform].displayName} account in Linked accounts first.`,
  );
}

export function duplicatePlatformAccount() {
  return new PlatformError(
    "duplicate_account",
    "This account is already verified on another DevRank profile. Check the handle or link a different account you own.",
  );
}
