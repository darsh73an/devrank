import {
  HttpUrlSchema,
  PLATFORM_METADATA,
  PlatformHandleSchema,
  type Platform,
} from "@devrank/contracts";

const handlePlaceholder = "profile-handle-placeholder";

function invalidProfile(platform: Platform) {
  return Object.assign(
    new Error(
      `Expected a valid ${PLATFORM_METADATA[platform].displayName} profile URL`,
    ),
    { status: 400 },
  );
}

function handleFromUrl(platform: Platform, input: string): string {
  const url = new URL(HttpUrlSchema.parse(input));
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
  if (handle !== handle.trim()) throw invalidProfile(platform);
  return PlatformHandleSchema.parse(handle);
}

export function normalizePlatformAccount(
  platform: Platform,
  rawHandle: string,
  rawProfileUrl?: string,
) {
  const handle = /^https?:\/\//.test(rawHandle.trim())
    ? handleFromUrl(platform, rawHandle)
    : PlatformHandleSchema.parse(rawHandle);
  if (
    rawProfileUrl !== undefined &&
    handleFromUrl(platform, rawProfileUrl).toLowerCase() !==
      handle.toLowerCase()
  ) {
    throw Object.assign(
      new Error("Profile URL and handle must identify the same account"),
      { status: 400 },
    );
  }
  return {
    handle,
    profileUrl: PLATFORM_METADATA[platform].buildProfileUrl(handle),
  };
}
