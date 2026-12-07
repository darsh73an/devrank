import { randomBytes } from "node:crypto";
import {
  PLATFORM_METADATA,
  PLATFORM_VERIFICATION_INSTRUCTIONS,
  PlatformHandleSchema,
  type Platform,
} from "@devrank/contracts";
import { z } from "zod";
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
  ) => Promise<readonly (string | null | undefined)[] | null>;
};

export function createPlatformVerifier(
  fetchers: VerificationFetchers = createVerificationFetchers(),
) {
  async function fetchEvidence<T>(
    platform: Platform,
    read: () => Promise<T | null>,
  ) {
    const name = PLATFORM_METADATA[platform].displayName;
    let evidence;
    try {
      evidence = await read();
    } catch {
      throw new PlatformError(
        "upstream_unavailable",
        `DevRank could not read public data from ${name}. Try again shortly.`,
      );
    }
    if (evidence === null) {
      throw new PlatformError(
        "profile_unavailable",
        `DevRank could not find the public ${name} profile. Check that the linked handle is correct and the profile is public, then try again.`,
      );
    }
    return evidence;
  }

  return {
    async hasToken(platform: TokenPlatform, handle: string, token: string) {
      const fields = await fetchEvidence(platform, () =>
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
      const sources = await fetchEvidence("github", () =>
        fetchers.githubLinkSources(githubHandle),
      );
      const urls = sources.flatMap(
        (source) => source?.match(/https?:\/\/[^\s<>"'`()[\]{};,]+/g) ?? [],
      );
      return accounts.filter(
        ({ platform, handle }) =>
          platform !== "github" &&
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
  result: z.array(
    z.object({
      handle: z.string(),
      firstName: optionalText,
      lastName: optionalText,
    }),
  ),
});
const leetcodeUser = z.object({
  data: z.object({
    matchedUser: z
      .object({
        username: z.string(),
        profile: z.object({ realName: optionalText, aboutMe: optionalText }),
      })
      .nullable(),
  }),
});

function requireMatchingHandle(actual: string | undefined, expected: string) {
  if (actual?.toLowerCase() !== expected.toLowerCase()) {
    throw new Error("Unexpected external profile");
  }
}

export function createVerificationFetchers(
  fetchHttp: typeof fetch = fetch,
): VerificationFetchers {
  async function read(url: string, init?: RequestInit): Promise<string | null> {
    const response = await fetchHttp(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return null;
      throw new Error(`Upstream returned ${response.status}`);
    }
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
          throw new Error("Upstream response exceeds the size limit");
        result += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
  }

  async function json<T>(
    schema: z.ZodType<T>,
    url: string,
    init?: RequestInit,
  ) {
    const content = await read(url, init);
    return content === null ? null : schema.parse(JSON.parse(content));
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

  async function getGithubProfile(handle: string) {
    const profile = await json(
      githubProfile,
      `https://api.github.com/users/${encodeURIComponent(handle)}`,
      githubRequest(),
    );
    if (profile) requireMatchingHandle(profile.login, handle);
    return profile;
  }

  async function getGithubReadme(handle: string) {
    const encoded = encodeURIComponent(handle);
    const url = `https://api.github.com/repos/${encoded}/${encoded}`;
    const repo = await json(githubRepository, url, githubRequest());
    if (!repo || repo.private) return null;
    requireMatchingHandle(repo.full_name, `${handle}/${handle}`);
    return read(
      `${url}/contents/README.md`,
      githubRequest("application/vnd.github.raw+json"),
    );
  }

  return {
    async profileFields(platform, handle) {
      const rawHandle = PlatformHandleSchema.parse(handle);
      const encoded = encodeURIComponent(rawHandle);
      switch (platform) {
        case "github": {
          const profile = await getGithubProfile(rawHandle);
          return profile ? [profile.bio, profile.name] : null;
        }
        case "leetcode": {
          const response = await json(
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
          const user = response?.data.matchedUser;
          if (user) requireMatchingHandle(user.username, rawHandle);
          return user ? [user.profile.realName, user.profile.aboutMe] : null;
        }
        case "codeforces": {
          const response = await json(
            codeforcesUsers,
            `https://codeforces.com/api/user.info?handles=${encoded}`,
          );
          if (!response) return null;
          const user = response.result[0];
          requireMatchingHandle(user?.handle, rawHandle);
          return [user.firstName, user.lastName];
        }
        case "codewars": {
          const user = await json(
            codewarsUser,
            `https://www.codewars.com/api/v1/users/${encoded}`,
          );
          if (user) requireMatchingHandle(user.username, rawHandle);
          return user ? [user.name] : null;
        }
        case "atcoder": {
          const html = await read(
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
    async githubLinkSources(handle) {
      const rawHandle = PlatformHandleSchema.parse(handle);
      const encoded = encodeURIComponent(rawHandle);
      const [profile, social, readme] = await Promise.all([
        getGithubProfile(rawHandle),
        json(
          githubSocial,
          `https://api.github.com/users/${encoded}/social_accounts?per_page=100`,
          githubRequest(),
        ),
        getGithubReadme(rawHandle),
      ]);
      if (!profile) return null;
      const blog = profile.blog?.trim();
      return [
        profile.bio,
        blog && (/^https?:\/\//.test(blog) ? blog : `https://${blog}`),
        ...(social?.map(({ url }) => url) ?? []),
        readme,
      ];
    },
  };
}
