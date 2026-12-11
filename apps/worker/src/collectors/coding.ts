import { randomUUID } from "node:crypto";
import {
  IdSchema,
  PlatformHandleSchema,
  PlatformSnapshotSchema,
  type PlatformFailureReason,
} from "@devrank/contracts";
import { z } from "zod";
import {
  readJson,
  requestTimeoutSchema,
  platformHttpFailure,
  platformRetryAfter,
  platformRetryDeadline,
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
  retries?: number;
};

export class CodingRequestError extends Error {
  constructor(
    public readonly reason: PlatformFailureReason,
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
    classifyError?: (
      data: unknown,
      status: number,
    ) => "rate_limited" | "not_found" | undefined;
  } = {},
) {
  const now = options.now ?? (() => new Date());
  const wait = options.sleep ?? sleep;
  const timeoutMs = requestTimeoutSchema.parse(options.timeoutMs ?? 10_000);
  let lastStartedAt = -Infinity;
  let cooldown: CodingRequestError | undefined;
  let pending = Promise.resolve();

  async function attempt(url: string, init?: RequestInit) {
    const currentTime = now().getTime();
    if (cooldown?.retryAt && cooldown.retryAt.getTime() > currentTime)
      throw cooldown;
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
        const currentTime = now().getTime();
        const retryAfter = platformRetryAfter(response, currentTime);
        const reasonFromStatus = platformHttpFailure(status, retryAfter);
        const rateLimited = () => {
          cooldown = new CodingRequestError(
            "rate_limited",
            status,
            new Date(platformRetryDeadline(currentTime, retryAfter)),
          );
          return cooldown;
        };
        if (reasonFromStatus === "rate_limited") {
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
        const reason = policy.classifyError?.(data, status);
        if (reason === "rate_limited") throw rateLimited();
        if (reason === "not_found")
          throw new CodingRequestError(reason, status);
        if (!response.ok) {
          const failure = new CodingRequestError(
            reasonFromStatus,
            status,
            retryAfter ? new Date(retryAfter) : undefined,
          );
          if (retryAfter) cooldown = failure;
          throw failure;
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
        if (
          failure.retryAt ||
          !transient ||
          retry >= (options.retries ?? policy.retries ?? 0)
        )
          throw failure;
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
