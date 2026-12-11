const maxResponseBytes = 8 * 1024 * 1024;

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

// Treat provider-supplied deadlines as untrusted. A single response cannot
// suppress requests indefinitely.
export function platformRetryDeadline(now: number, deadline = 0) {
  return Math.min(deadline || now + 60_000, now + 24 * 60 * 60_000);
}

export function githubRateLimitReset(headers: Headers) {
  if (headers.get("x-ratelimit-remaining") !== "0") return 0;
  const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
  return reset > 0 && Number.isFinite(new Date(reset + 1000).getTime())
    ? reset + 1000
    : 0;
}

export function platformRetryAfter(
  { status, headers }: Response,
  now: number,
  github = false,
) {
  const retryAfter = [403, 429, 503].includes(status)
    ? retryAfterTime(headers, now)
    : 0;
  const reset = github ? githubRateLimitReset(headers) : 0;
  const deadline = Math.max(retryAfter, reset > now ? reset : 0);
  if (
    deadline ||
    status === 429 ||
    (github && status === 403 && headers.get("x-ratelimit-remaining") === "0")
  )
    return platformRetryDeadline(now, deadline);
  return 0;
}

export function platformHttpFailure(
  status: number,
  retryAt = 0,
): "not_found" | "rate_limited" | "http_error" {
  return status === 404
    ? "not_found"
    : status === 429 || (status === 403 && retryAt)
      ? "rate_limited"
      : "http_error";
}
