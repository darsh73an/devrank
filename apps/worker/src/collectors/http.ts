import { z } from "zod";

export {
  githubRateLimitReset,
  platformHttpFailure,
  platformRetryAfter,
  platformRetryDeadline,
  readJson,
  retryAfterTime,
} from "@devrank/api/http";

export const requestTimeoutSchema = z.number().int().min(1).max(60_000);

export function sleep(delayMs: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, delayMs));
}

export async function withRequestTimeout<T>(
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
  timeoutError: () => Error,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } catch (error) {
    throw controller.signal.aborted ? timeoutError() : error;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
