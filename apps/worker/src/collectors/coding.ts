import { randomUUID } from "node:crypto";
import {
  IdSchema,
  PlatformHandleSchema,
  PlatformSnapshotSchema,
} from "@devrank/contracts";
import { z } from "zod";
import {
  readJson,
  requestTimeoutSchema,
  retryAfterTime,
  sleep,
  withRequestTimeout,
} from "./http";

export const codingInputSchema = z.object({
  handle: PlatformHandleSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
});
type CodingInput = z.input<typeof codingInputSchema>;

export type CodingCollectorOptions = {
  now?: () => Date;
  sleep?: (delayMs: number) => Promise<void>;
  timeoutMs?: number;
  createId?: () => string;
};

export class CodingRequestError extends Error {
  constructor(
    public readonly reason:
      | "http_error"
      | "rate_limited"
      | "timeout"
      | "network_error"
      | "invalid_response"
      | "not_found"
      | "graphql_error"
      | "access_unavailable",
    public readonly status?: number,
    public readonly retryAt?: Date,
  ) {
    super(
      `Coding evidence request failed (${reason}${status === undefined ? "" : `, HTTP ${status}`})`,
    );
    this.name = "CodingRequestError";
  }
}

export function collectionIssue<Stage extends string>(
  stage: Stage,
  error: unknown,
) {
  if (!(error instanceof CodingRequestError)) throw error;
  return {
    stage,
    reason: error.reason,
    ...(error.status !== undefined ? { status: error.status } : {}),
    ...(error.retryAt ? { retryAt: error.retryAt.toISOString() } : {}),
  };
}

export function createCodingSnapshot(
  platform: "codeforces" | "leetcode",
  options: CodingCollectorOptions,
) {
  return (
    { candidateProfileId, collectionRunId }: CodingInput,
    rawPayload: Record<string, unknown>,
    normalizedMetrics: Record<string, unknown>,
  ) => {
    const fetchedAt = (options.now?.() ?? new Date()).toISOString();
    return PlatformSnapshotSchema.parse({
      id: options.createId?.() ?? randomUUID(),
      candidateProfileId,
      collectionRunId,
      platform,
      collectionMethod: "auto_fetched",
      rawPayload,
      normalizedMetrics,
      trustWeight: 1,
      fetchedAt,
      createdAt: fetchedAt,
    });
  };
}

export function createCodingClient(
  fetchHttp: typeof fetch,
  options: CodingCollectorOptions,
  policy: {
    intervalMs?: number;
    retries?: number;
    classifyError?: (data: unknown) => "rate_limited" | "not_found" | undefined;
  } = {},
) {
  const now = options.now ?? (() => new Date());
  const wait = options.sleep ?? sleep;
  const timeoutMs = requestTimeoutSchema.parse(options.timeoutMs ?? 10_000);
  let lastStartedAt = -Infinity;
  let rateLimit: CodingRequestError | undefined;
  let pending = Promise.resolve();

  async function attempt(url: string, init?: RequestInit) {
    const currentTime = now().getTime();
    if (rateLimit?.retryAt && rateLimit.retryAt.getTime() > currentTime)
      throw rateLimit;
    const delay = lastStartedAt + (policy.intervalMs ?? 0) - currentTime;
    if (delay > 0) await wait(delay);
    lastStartedAt = now().getTime();

    return withRequestTimeout(
      timeoutMs,
      async (signal) => {
        const response = await fetchHttp(url, {
          ...init,
          redirect: "error",
          signal,
        });
        const { headers, status } = response;
        const retryAfter = retryAfterTime(headers, now().getTime());
        const rateLimited = () => {
          rateLimit = new CodingRequestError(
            "rate_limited",
            status,
            new Date(retryAfter || now().getTime() + 60_000),
          );
          return rateLimit;
        };
        if (status === 429 || (status === 403 && retryAfter)) {
          void response.body?.cancel().catch(() => {});
          throw rateLimited();
        }

        const invalidResponse = () =>
          new CodingRequestError("invalid_response", status);
        let data: unknown;
        if (response.ok) {
          data = await readJson(response, invalidResponse);
        } else if (
          policy.classifyError &&
          headers.get("content-type")?.includes("json")
        ) {
          data = await readJson(response, invalidResponse).catch(
            (error: unknown) => {
              if (error instanceof CodingRequestError) return null;
              throw error;
            },
          );
        } else {
          void response.body?.cancel().catch(() => {});
        }
        const reason = policy.classifyError?.(data);
        if (reason === "rate_limited") throw rateLimited();
        if (reason === "not_found")
          throw new CodingRequestError(reason, status);
        if (!response.ok) {
          if (retryAfter && status === 503) throw rateLimited();
          throw new CodingRequestError("http_error", status);
        }
        return { data, status };
      },
      () => new CodingRequestError("timeout"),
    );
  }

  async function request(url: string, init?: RequestInit) {
    for (let retry = 0; ; retry++) {
      try {
        return await attempt(url, init);
      } catch (error) {
        const failure =
          error instanceof CodingRequestError
            ? error
            : new CodingRequestError("network_error");
        const transient =
          failure.reason === "timeout" ||
          failure.reason === "network_error" ||
          (failure.reason === "http_error" && (failure.status ?? 0) >= 500);
        if (!transient || retry >= (policy.retries ?? 0)) throw failure;
        await wait(1_000 * 2 ** retry);
      }
    }
  }

  return (url: string, init?: RequestInit) => {
    const result = pending.then(() => request(url, init));
    pending = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}
