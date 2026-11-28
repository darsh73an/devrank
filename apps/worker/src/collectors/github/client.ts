import { z } from "zod";

const api = "https://api.github.com";
const maxResponseBytes = 8 * 1024 * 1024;

export type GithubClientOptions = {
  userToken?: string;
  serverToken?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  sleep?: (delayMs: number) => Promise<void>;
};

export class GithubRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly retryAt?: Date,
  ) {
    super(
      retryAt
        ? "GitHub rate limit reached"
        : `GitHub request failed (${status})`,
    );
  }
}

const rateMessage = z.object({ message: z.string() }).safeParse;
const graphqlErrors = z.object({
  errors: z.array(
    z.object({ type: z.string().optional(), message: z.string().optional() }),
  ),
});

async function readJson(response: Response) {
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
      if (bytes > maxResponseBytes)
        throw new Error("GitHub response exceeded size limit");
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
  content += decoder.decode();
  try {
    return JSON.parse(content) as unknown;
  } catch {
    if (response.ok) throw new Error("GitHub returned malformed JSON");
    return null;
  }
}

function retryTime(headers: Headers, now: number, previousLimits: number) {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const date = /^\d+$/.test(retryAfter)
      ? now + Number(retryAfter) * 1000
      : Date.parse(retryAfter);
    if (Number.isFinite(date) && date >= now) return Math.max(now + 1000, date);
  }
  if (headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
    if (Number.isFinite(reset) && reset > now) return reset + 1000;
  }
  return now + 60_000 * 2 ** previousLimits;
}

export function createGithubClient(options: GithubClientOptions = {}) {
  const fetchHttp = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const sleep =
    options.sleep ??
    ((delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)));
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
    consecutiveLimits: 0,
  }));

  async function attempt(
    path: string,
    token: string | undefined,
    body: object | undefined,
    previousLimits: number,
  ) {
    let response: Response;
    try {
      response = await fetchHttp(`${api}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          ...(body ? { "content-type": "application/json" } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new GithubRequestError(503);
    }
    if (response.status >= 500) {
      await response.body?.cancel();
      throw new GithubRequestError(response.status);
    }
    let data: unknown;
    try {
      data = await readJson(response);
    } catch (error) {
      if (
        error instanceof Error &&
        ["AbortError", "TimeoutError", "TypeError"].includes(error.name)
      ) {
        throw new GithubRequestError(503);
      }
      throw error;
    }
    const message = rateMessage(data).data?.message;
    const graph = body ? graphqlErrors.safeParse(data).data : undefined;
    if (
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.has("retry-after") ||
          response.headers.get("x-ratelimit-remaining") === "0" ||
          /rate limit|abuse detection/i.test(message ?? ""))) ||
      graph?.errors.some(
        ({ type, message }) =>
          type === "RATE_LIMITED" || /rate limit/i.test(message ?? ""),
      )
    ) {
      throw new GithubRequestError(
        response.status === 403 ? 403 : 429,
        new Date(retryTime(response.headers, now().getTime(), previousLimits)),
      );
    }
    if (!response.ok) throw new GithubRequestError(response.status);
    if (graph?.errors.length) throw new GithubRequestError(422);
    return { data, headers: response.headers };
  }

  return {
    authenticated: tokens.length > 0,
    async request(path: `/${string}`, body?: object) {
      let retries = 0;
      while (true) {
        const currentTime = now().getTime();
        const ready = credentials.find(
          ({ token, blockedUntil, rejected }) =>
            !rejected && blockedUntil <= currentTime && (!body || token),
        );
        if (!ready) {
          const next = Math.min(
            ...credentials
              .filter(({ rejected, token }) => !rejected && (!body || token))
              .map(({ blockedUntil }) => blockedUntil),
          );
          if (!Number.isFinite(next)) throw new GithubRequestError(401);
          const delayMs = Math.max(next - now().getTime(), 0);
          if (retries >= 2 || delayMs > 60_000)
            throw new GithubRequestError(429, new Date(next));
          retries++;
          await sleep(delayMs);
          continue;
        }
        try {
          const result = await attempt(
            path,
            ready.token,
            body,
            ready.consecutiveLimits,
          );
          ready.consecutiveLimits = 0;
          return result;
        } catch (error) {
          if (!(error instanceof GithubRequestError)) throw error;
          if (error.retryAt || (error.status === 401 && ready.token)) {
            if (error.retryAt) {
              ready.blockedUntil = error.retryAt.getTime();
              ready.consecutiveLimits++;
            } else ready.rejected = true;
            continue;
          }
          if (error.status < 500 || retries >= 2) throw error;
          await sleep(1_000 * 2 ** retries);
          retries++;
        }
      }
    },
  };
}

export type GithubClient = ReturnType<typeof createGithubClient>;

export function pageFor(headers: Headers, relation: "next" | "last") {
  for (const part of headers.get("link")?.split(",") ?? []) {
    const match = part.match(/^\s*<([^>]+)>;\s*rel="([^"]+)"/);
    if (match?.[2] !== relation) continue;
    try {
      const page = Number(new URL(match[1]).searchParams.get("page"));
      if (Number.isSafeInteger(page) && page > 0) return page;
    } catch {
      return undefined;
    }
  }
}
