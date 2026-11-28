import { z } from "zod";

const maxResponseBytes = 8 * 1024 * 1024;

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

export async function readJson(
  response: Response,
  invalidResponse: () => Error,
) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let content = "";
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) throw invalidResponse();
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  try {
    return JSON.parse(content + decoder.decode()) as unknown;
  } catch {
    throw invalidResponse();
  }
}

export function retryAfterTime(headers: Headers, now: number): number {
  const header = headers.get("retry-after");
  if (!header) return 0;
  const time = /^\d+$/.test(header)
    ? now + Number(header) * 1000
    : Date.parse(header);
  return Number.isFinite(new Date(time).getTime()) && time >= now
    ? Math.max(now + 1000, time)
    : 0;
}
