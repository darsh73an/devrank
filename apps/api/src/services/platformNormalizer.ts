import {
  HttpUrlSchema,
  invalidPlatformHandleMessage,
  PLATFORM_METADATA,
  PlatformHandleSchema,
  type Platform,
} from "@devrank/contracts";

import { PlatformError } from "./platformErrors";

const handlePlaceholder = "profile-handle-placeholder";

export function invalidProfile(platform: Platform) {
  const metadata = PLATFORM_METADATA[platform];
  return new PlatformError(
    "invalid_profile_url",
    `Enter your public ${metadata.displayName} profile URL, such as ${metadata.buildProfileUrl("your-handle")}.`,
  );
}

function handleFromUrl(platform: Platform, input: string): string {
  const parsedUrl = HttpUrlSchema.safeParse(input);
  if (!parsedUrl.success) throw invalidProfile(platform);
  const url = new URL(parsedUrl.data);
  const canonical = new URL(
    PLATFORM_METADATA[platform].buildProfileUrl(handlePlaceholder),
  );
  const hostname = (value: URL) => value.hostname.replace(/^www\./, "");
  if (
    hostname(url) !== hostname(canonical) ||
    url.username ||
    url.password ||
    url.port ||
    input.includes("\\")
  ) {
    throw invalidProfile(platform);
  }

  // Read the original path to avoid accepting dot segments removed by URL parsing.
  const rawPath =
    input.trim().match(/^https?:\/\/[^/?#]+(\/[^?#]*)/)?.[1] ?? "";
  const segments = rawPath.replace(/\/$/, "").split("/");
  const expected = canonical.pathname.replace(/\/$/, "").split("/");
  const position = expected.indexOf(handlePlaceholder);
  if (
    segments.length !== expected.length ||
    expected.some(
      (segment, index) => index !== position && segments[index] !== segment,
    )
  ) {
    throw invalidProfile(platform);
  }

  let handle: string;
  try {
    handle = decodeURIComponent(segments[position]);
  } catch {
    throw invalidProfile(platform);
  }
  if (
    handle !== handle.trim() ||
    !PlatformHandleSchema.safeParse(handle).success
  ) {
    throw invalidProfile(platform);
  }
  return handle;
}

export function normalizePlatformAccount(
  platform: Platform,
  rawHandle: string,
  rawProfileUrl?: string,
) {
  const parsedHandle = PlatformHandleSchema.safeParse(
    /^https?:\/\//.test(rawHandle.trim())
      ? handleFromUrl(platform, rawHandle)
      : rawHandle,
  );
  if (!parsedHandle.success) {
    throw new PlatformError(
      "invalid_handle",
      invalidPlatformHandleMessage(platform),
    );
  }
  const handle = parsedHandle.data;
  if (
    rawProfileUrl !== undefined &&
    handleFromUrl(platform, rawProfileUrl).toLowerCase() !==
      handle.toLowerCase()
  ) {
    throw new PlatformError(
      "profile_url_mismatch",
      "The handle and profile URL identify different accounts. Enter the handle and URL for the same account.",
    );
  }
  return {
    handle,
    profileUrl: PLATFORM_METADATA[platform].buildProfileUrl(handle),
  };
}
