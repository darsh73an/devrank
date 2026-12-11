import { randomBytes } from "node:crypto";
import {
  classifyCodeforcesFailure,
  PLATFORM_METADATA,
  PLATFORM_VERIFICATION_INSTRUCTIONS,
  PlatformHandleSchema,
  type Platform,
  type PlatformFailure,
} from "@devrank/contracts";
import { z } from "zod";
import {
  platformHttpFailure,
  platformRetryAfter,
  platformRetryDeadline,
} from "../ai/http";
import { PlatformError } from "./platformErrors";
import { normalizePlatformAccount } from "./platformNormalizer";

export type TokenPlatform = keyof typeof PLATFORM_VERIFICATION_INSTRUCTIONS;

export function supportsTokenVerification(
  platform: Platform,
): platform is TokenPlatform {
  return Object.hasOwn(PLATFORM_VERIFICATION_INSTRUCTIONS, platform);
}

export function createVerificationChallenge(
  platform: TokenPlatform,
  handle: string,
  now = new Date(),
) {
  return {
    platform,
    handle,
    verificationToken: `devrank-${randomBytes(16).toString("hex")}`,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
    instructions: PLATFORM_VERIFICATION_INSTRUCTIONS[platform],
  };
}

export type VerificationFetchers = {
  profileFields: (
    platform: TokenPlatform,
    handle: string,
  ) => Promise<readonly (string | null | undefined)[] | null>;
  githubLinkSources: (
    handle: string,
    complete?: (sources: readonly (string | null | undefined)[]) => boolean,
  ) => Promise<readonly (string | null | undefined)[] | null>;
};

class VerificationReadError extends Error {
  constructor(readonly failure: PlatformFailure) {
    super(failure.reason);
  }
}

export function createPlatformVerifier(
  fetchers: VerificationFetchers = createVerificationFetchers(),
) {
  async function fetchEvidence<T>(
    platform: Platform,
    operation: "token" | "cross_links",
    read: () => Promise<T | null>,
  ) {
    const name = PLATFORM_METADATA[platform].displayName;
    let evidence;
    try {
      evidence = await read();
    } catch (error) {
      const failure: PlatformFailure =
        error instanceof VerificationReadError
          ? error.failure
          : { reason: "network_error" };
      if (failure.reason !== "not_found") {
        console.warn("Platform verification lookup failed", {
          platform,
          operation,
          ...failure,
        });
        const message =
          failure.reason === "rate_limited"
            ? `${name} is limiting profile checks. Wait before trying again.`
            : `DevRank could not read public data from ${name}. Try again shortly.`;
        throw new PlatformError("upstream_unavailable", message, failure);
      }
      evidence = null;
    }
    if (evidence === null) {
      throw new PlatformError(
        "profile_unavailable",
        `DevRank could not find the public ${name} profile. Check that the linked handle is correct and the profile is public, then try again.`,
        { reason: "not_found" },
      );
    }
    return evidence;
  }

  return {
    async hasToken(platform: TokenPlatform, handle: string, token: string) {
      const fields = await fetchEvidence(platform, "token", () =>
        fetchers.profileFields(platform, handle),
      );
      return fields.some((field) =>
        field?.split(/[^a-zA-Z0-9_-]+/).includes(token),
      );
    },
    async findCrossLinks<T extends { platform: Platform; handle: string }>(
      githubHandle: string,
      accounts: T[],
    ) {
      const targets = accounts.filter(({ platform }) => platform !== "github");
      if (!targets.length) return [];
      function matching(sources: readonly (string | null | undefined)[]) {
        const urls = sources.flatMap(
          (source) => source?.match(/https?:\/\/[^\s<>"'`()[\]{};,]+/g) ?? [],
        );
        return targets.filter(({ platform, handle }) =>
          urls.some((url) => {
            try {
              return (
                normalizePlatformAccount(platform, url).handle.toLowerCase() ===
                handle.toLowerCase()
              );
            } catch {
              return false;
            }
          }),
        );
      }
      const sources = await fetchEvidence("github", "cross_links", () =>
        fetchers.githubLinkSources(
          githubHandle,
          (fields) => matching(fields).length === targets.length,
        ),
      );
      return matching(sources);
    },
  };
}

const optionalText = z.string().nullish();
const githubProfile = z.object({
  login: z.string(),
  name: optionalText,
  bio: optionalText,
  blog: optionalText,
});
const githubSocial = z.array(z.object({ url: z.string() }));
const githubRepository = z.object({
  private: z.boolean(),
  full_name: z.string(),
});
const codewarsUser = z.object({ username: z.string(), name: optionalText });
const codeforcesUsers = z.object({
  status: z.literal("OK"),
  result: z
    .array(
      z.object({
        handle: z.string(),
        firstName: optionalText,
        lastName: optionalText,
      }),
    )
    .max(1),
});
const leetcodeUser = z.object({
  errors: z.array(z.unknown()).optional(),
  data: z
    .object({
      matchedUser: z
        .object({
          username: z.string(),
          profile: z.object({ realName: optionalText, aboutMe: optionalText }),
        })
        .nullable(),
    })
    .nullish(),
});

function requireMatchingHandle(actual: string | undefined, expected: string) {
  if (actual?.toLowerCase() !== expected.toLowerCase()) {
    throw new VerificationReadError({ reason: "invalid_response" });
  }
}

async function readText(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let result = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return result + decoder.decode();
      size += value.byteLength;
      if (size > 512 * 1024)
        throw new VerificationReadError({
          reason: "invalid_response",
          status: response.status,
        });
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new VerificationReadError({ reason: "invalid_response" });
  }
}

export function createVerificationFetchers(
  fetchHttp: typeof fetch = fetch,
  timeoutMs = 5_000,
): VerificationFetchers {
  const cooldowns = new Map<TokenPlatform, PlatformFailure>();

  async function read(
    platform: TokenPlatform,
    signal: AbortSignal,
    url: string,
    init?: RequestInit,
  ): Promise<string | null> {
    const cooldown = cooldowns.get(platform);
    if (cooldown?.retryAt && Date.parse(cooldown.retryAt) > Date.now())
      throw new VerificationReadError(cooldown);

    try {
      signal.throwIfAborted();
      const response = await fetchHttp(url, {
        ...init,
        redirect: "error",
        signal,
      });
      const { status } = response;
      const now = Date.now();
      const deadline = platformRetryAfter(response, now, platform === "github");
      const reason = platformHttpFailure(status, deadline);
      const failure: PlatformFailure = { reason, status };
      function recordCooldown(
        reason: PlatformFailure["reason"],
        until: number,
      ) {
        const limited = {
          reason,
          status,
          retryAt: new Date(until).toISOString(),
        };
        if (!(Date.parse(cooldowns.get(platform)?.retryAt ?? "") > until))
          cooldowns.set(platform, limited);
        return limited;
      }
      const limited = deadline
        ? recordCooldown(
            response.ok || reason === "not_found" ? "rate_limited" : reason,
            deadline,
          )
        : undefined;

      const inspectFailure =
        !deadline &&
        ((platform === "codeforces" && reason !== "not_found") ||
          (platform === "github" && status === 403));
      if (!response.ok && !inspectFailure) {
        void response.body?.cancel().catch(() => {});
        if (reason === "not_found") return null;
        throw new VerificationReadError(limited ?? failure);
      }

      let content: string;
      try {
        content = await readText(response);
      } catch (error) {
        if (response.ok || !(error instanceof VerificationReadError))
          throw error;
        throw new VerificationReadError(failure);
      }
      if (platform === "codeforces" || inspectFailure) {
        let data: unknown;
        try {
          data = parseJson(content);
        } catch (error) {
          if (response.ok) throw error;
        }
        const githubLimit =
          platform === "github" &&
          /rate limit|abuse detection/i.test(
            z.object({ message: z.string() }).safeParse(data).data?.message ??
              "",
          );
        const classified =
          platform === "codeforces"
            ? classifyCodeforcesFailure(data, status)
            : undefined;
        if (classified === "not_found") return null;
        if (classified === "rate_limited" || githubLimit) {
          throw new VerificationReadError(
            recordCooldown("rate_limited", platformRetryDeadline(now)),
          );
        }
      }
      if (!response.ok) throw new VerificationReadError(failure);
      return content;
    } catch (error) {
      if (signal.aborted)
        throw new VerificationReadError({ reason: "timeout" });
      if (error instanceof VerificationReadError) throw error;
      throw new VerificationReadError({ reason: "network_error" });
    }
  }

  async function json<T>(
    platform: TokenPlatform,
    signal: AbortSignal,
    schema: z.ZodType<T>,
    url: string,
    init?: RequestInit,
  ) {
    const content = await read(platform, signal, url, init);
    if (content === null) return null;
    const parsed = schema.safeParse(parseJson(content));
    if (!parsed.success)
      throw new VerificationReadError({ reason: "invalid_response" });
    return parsed.data;
  }

  function githubRequest(accept = "application/vnd.github+json"): RequestInit {
    const token = process.env.GITHUB_TOKEN;
    return {
      headers: {
        Accept: accept,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    };
  }

  async function getGithubProfile(handle: string, signal: AbortSignal) {
    const profile = await json(
      "github",
      signal,
      githubProfile,
      `https://api.github.com/users/${encodeURIComponent(handle)}`,
      githubRequest(),
    );
    if (profile) requireMatchingHandle(profile.login, handle);
    return profile;
  }

  async function getGithubReadme(handle: string, signal: AbortSignal) {
    const encoded = encodeURIComponent(handle);
    const url = `https://api.github.com/repos/${encoded}/${encoded}`;
    const repo = await json(
      "github",
      signal,
      githubRepository,
      url,
      githubRequest(),
    );
    if (!repo || repo.private) return null;
    requireMatchingHandle(repo.full_name, `${handle}/${handle}`);
    return read(
      "github",
      signal,
      `${url}/contents/README.md`,
      githubRequest("application/vnd.github.raw+json"),
    );
  }

  return {
    async profileFields(platform, handle) {
      const signal = AbortSignal.timeout(timeoutMs);
      const rawHandle = PlatformHandleSchema.parse(handle);
      const encoded = encodeURIComponent(rawHandle);
      switch (platform) {
        case "github": {
          const profile = await getGithubProfile(rawHandle, signal);
          return profile ? [profile.bio, profile.name] : null;
        }
        case "leetcode": {
          const response = await json(
            platform,
            signal,
            leetcodeUser,
            "https://leetcode.com/graphql/",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Referer: `https://leetcode.com/u/${encoded}/`,
              },
              body: JSON.stringify({
                query:
                  "query DevRankVerification($username: String!) { matchedUser(username: $username) { username profile { realName aboutMe } } }",
                variables: { username: rawHandle },
              }),
            },
          );
          if (!response) return null;
          if (response.errors?.length)
            throw new VerificationReadError({ reason: "graphql_error" });
          if (!response.data)
            throw new VerificationReadError({ reason: "invalid_response" });
          const user = response.data.matchedUser;
          if (user) requireMatchingHandle(user.username, rawHandle);
          return user ? [user.profile.realName, user.profile.aboutMe] : null;
        }
        case "codeforces": {
          const response = await json(
            platform,
            signal,
            codeforcesUsers,
            `https://codeforces.com/api/user.info?handles=${encoded}`,
          );
          if (!response) return null;
          const user = response.result[0];
          if (!user) return null;
          requireMatchingHandle(user.handle, rawHandle);
          return [user.firstName, user.lastName];
        }
        case "codewars": {
          const user = await json(
            platform,
            signal,
            codewarsUser,
            `https://www.codewars.com/api/v1/users/${encoded}`,
          );
          if (user) requireMatchingHandle(user.username, rawHandle);
          return user ? [user.name] : null;
        }
        case "atcoder": {
          const html = await read(
            platform,
            signal,
            `${PLATFORM_METADATA.atcoder.buildProfileUrl(rawHandle)}?lang=en`,
          );
          if (html === null) return null;
          requireMatchingHandle(
            html.match(
              /<title>\s*([a-zA-Z0-9_-]+)\s*-\s*AtCoder\s*<\/title>/i,
            )?.[1],
            rawHandle,
          );
          const affiliation = html.match(
            /<th\b[^>]*>\s*Affiliation\s*<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>/i,
          )?.[1];
          return [affiliation?.replace(/<[^>]*>/g, "")];
        }
      }
    },
    async githubLinkSources(handle, complete) {
      const signal = AbortSignal.timeout(timeoutMs);
      const rawHandle = PlatformHandleSchema.parse(handle);
      const encoded = encodeURIComponent(rawHandle);
      const profile = await getGithubProfile(rawHandle, signal);
      if (!profile) return null;
      const blog = profile.blog?.trim();
      const sources = [
        profile.bio,
        blog && (/^https?:\/\//.test(blog) ? blog : `https://${blog}`),
      ];
      if (complete?.(sources)) return sources;
      const social = await json(
        "github",
        signal,
        githubSocial,
        `https://api.github.com/users/${encoded}/social_accounts?per_page=100`,
        githubRequest(),
      );
      sources.push(...(social?.map(({ url }) => url) ?? []));
      if (!complete?.(sources))
        sources.push(await getGithubReadme(rawHandle, signal));
      return sources;
    },
  };
}
