import { z } from "zod";
import type { PlatformFailureReason } from "@devrank/contracts";
import {
  githubRateLimitReset,
  platformHttpFailure,
  platformRetryAfter,
  platformRetryDeadline,
  readJson,
  requestTimeoutSchema,
  retryAfterTime,
  sleep,
} from "../http";

const api = "https://api.github.com";
const maxWaitMs = 60_000;
const maxRetries = 2;
const rateMessageSchema = z.object({ message: z.string() });

export type GithubClientOptions = {
  userToken?: string;
  serverToken?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  sleep?: (delayMs: number) => Promise<void>;
  timeoutMs?: number;
  deferRateLimits?: boolean;
  retries?: number;
};

export type GithubFailureReason = PlatformFailureReason;

export class GithubRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: GithubFailureReason = platformHttpFailure(status),
    public readonly retryAt?: Date,
  ) {
    super(`GitHub request failed (${reason}, HTTP ${status})`);
    this.name = "GithubRequestError";
  }
}

export function createGithubClient(options: GithubClientOptions = {}) {
  const fetchHttp = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const wait = options.sleep ?? sleep;
  const timeoutMs = requestTimeoutSchema.parse(options.timeoutMs ?? 10_000);
  const tokens = [
    ...new Set(
      [
        options.userToken,
        options.serverToken ?? process.env.GITHUB_TOKEN,
      ].flatMap((token) => token?.trim() || []),
    ),
  ];
  const credentials = (tokens.length ? tokens : [undefined]).map((token) => ({
    token,
    blockedUntil: 0,
    rejected: false,
  }));
  let secondaryBlockedUntil = 0;
  let consecutiveSecondaryLimits = 0;

  async function attempt(
    path: `/${string}`,
    credential: (typeof credentials)[number],
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response | undefined;
    try {
      const result = await fetchHttp(`${api}${path}`, {
        headers: {
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          ...(credential.token
            ? { authorization: `Bearer ${credential.token}` }
            : {}),
        },
        redirect: "error",
        signal: controller.signal,
      });
      response = result;
      const { status, headers } = result;
      const invalidResponse = () =>
        new GithubRequestError(status, "invalid_response");
      const reset = githubRateLimitReset(headers);
      const currentTime = now().getTime();
      if (reset > currentTime)
        credential.blockedUntil = platformRetryDeadline(currentTime, reset);

      if (!response.ok) {
        const retryAt = retryAfterTime(response.headers, currentTime);
        if (status === 503 && retryAt) {
          secondaryBlockedUntil = platformRetryAfter(
            response,
            currentTime,
            true,
          );
          throw new GithubRequestError(
            status,
            "http_error",
            new Date(secondaryBlockedUntil),
          );
        }
        // A secondary limit can apply across credentials.
        if (response.status === 403 || response.status === 429) {
          const primary = response.headers.get("x-ratelimit-remaining") === "0";
          let secondary = response.status === 429 && !primary;
          if (response.status === 403 && !primary && !retryAt) {
            const payload = await readJson(response, invalidResponse).catch(
              (error: unknown) => {
                if (error instanceof GithubRequestError) return null;
                throw error;
              },
            );
            const message = rateMessageSchema.safeParse(payload).data?.message;
            secondary = /rate limit|abuse detection/i.test(message ?? "");
          }
          if (secondary || retryAt) {
            secondaryBlockedUntil = platformRetryDeadline(
              currentTime,
              Math.max(
                retryAt ||
                  currentTime +
                    60_000 * 2 ** Math.min(consecutiveSecondaryLimits, 5),
                reset,
              ),
            );
            consecutiveSecondaryLimits++;
            throw new GithubRequestError(
              response.status,
              "rate_limited",
              new Date(secondaryBlockedUntil),
            );
          }
          if (primary) {
            credential.blockedUntil = platformRetryDeadline(
              currentTime,
              reset > currentTime ? reset : 0,
            );
            throw new GithubRequestError(
              response.status,
              "rate_limited",
              new Date(credential.blockedUntil),
            );
          }
        }
        throw new GithubRequestError(response.status);
      }
      const data = await readJson(response, invalidResponse);
      consecutiveSecondaryLimits = 0;
      return { data, headers: response.headers };
    } catch (error) {
      if (controller.signal.aborted)
        throw new GithubRequestError(503, "timeout");
      if (error instanceof GithubRequestError) throw error;
      throw new GithubRequestError(503, "network_error");
    } finally {
      if (!response?.ok) void response?.body?.cancel().catch(() => {});
      clearTimeout(timer);
      controller.abort();
    }
  }

  return {
    async request(path: `/${string}`) {
      let retries = 0;
      let remainingWait = maxWaitMs;
      let limitError: GithubRequestError | undefined;
      while (true) {
        const currentTime = now().getTime();
        const available = credentials.filter(({ rejected }) => !rejected);
        if (!available.length) throw new GithubRequestError(401);
        const ready = available.find(
          ({ blockedUntil }) =>
            Math.max(blockedUntil, secondaryBlockedUntil) <= currentTime,
        );
        if (!ready) {
          const next = Math.max(
            secondaryBlockedUntil,
            Math.min(...available.map(({ blockedUntil }) => blockedUntil)),
          );
          const delay = next - currentTime;
          if (
            options.deferRateLimits ||
            retries >= (options.retries ?? maxRetries) ||
            delay > remainingWait
          )
            throw limitError?.retryAt?.getTime() === next
              ? limitError
              : new GithubRequestError(429, "rate_limited", new Date(next));
          retries++;
          remainingWait -= delay;
          await wait(delay);
          continue;
        }
        try {
          return await attempt(path, ready);
        } catch (error) {
          if (!(error instanceof GithubRequestError)) throw error;
          if (error.retryAt) {
            // A transport can apply a shared limit before an HTTP request is sent.
            if (
              Math.max(ready.blockedUntil, secondaryBlockedUntil) <
              error.retryAt.getTime()
            )
              throw error;
            limitError = error;
            continue;
          }
          if (error.status === 401 && ready.token) {
            ready.rejected = true;
            continue;
          }
          const delay = 1_000 * 2 ** retries;
          if (
            error.reason === "invalid_response" ||
            error.status < 500 ||
            retries >= (options.retries ?? maxRetries) ||
            delay > remainingWait
          )
            throw error;
          retries++;
          remainingWait -= delay;
          await wait(delay);
        }
      }
    },
  };
}

export type GithubClient = ReturnType<typeof createGithubClient>;

// Read only the page number. Requests always use the original endpoint and filters.
export function pageFor(headers: Headers, relation: "next" | "last") {
  for (const part of headers.get("link")?.split(",") ?? []) {
    const match = part.match(/^\s*<([^>]+)>;\s*rel="([^"]+)"/);
    if (match?.[2] !== relation) continue;
    let url: URL;
    try {
      url = new URL(match[1]);
    } catch {
      throw new GithubRequestError(200, "invalid_response");
    }
    const page = Number(url.searchParams.get("page"));
    if (
      url.origin !== api ||
      url.username ||
      url.password ||
      !Number.isSafeInteger(page) ||
      page < 1
    )
      throw new GithubRequestError(200, "invalid_response");
    return page;
  }
}
