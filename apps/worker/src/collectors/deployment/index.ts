import { randomUUID } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import {
  DeploymentVerificationSchema,
  IdSchema,
  type DeploymentVerification,
} from "@devrank/contracts";
import { retryAfterTime, withRequestTimeout } from "../http";
import {
  getHostname,
  isPublicAddress,
  isPublicHostname,
  resolveAddresses,
} from "./addresses";

const timeoutMs = 5000;
const maxUrlLength = 8192;
const maxHeaderBytes = 8 * 1024;
const maxBodyBytes = 256 * 1024;
const maxRedirects = 3;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

type FailureReason =
  | "invalid_url"
  | "unsupported_protocol"
  | "credentials_not_allowed"
  | "unsafe_port"
  | "blocked_address"
  | "dns_failed"
  | "timeout"
  | "request_failed"
  | "invalid_response"
  | "response_too_large"
  | "http_status"
  | "invalid_redirect"
  | "redirect_loop"
  | "too_many_redirects";

export type DeploymentVerificationResult = {
  verification: DeploymentVerification | null;
  failureReason: FailureReason | null;
  retryAt?: string;
};

class VerificationError extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
  }
}

function parseTarget(value: string, base?: URL): URL {
  const input = value.trim();
  const invalidReason = base ? "invalid_redirect" : "invalid_url";
  if (
    input.length === 0 ||
    input.length > maxUrlLength ||
    /[\s\\\u0000-\u001f\u007f]/u.test(input)
  )
    throw new VerificationError(invalidReason);

  const scheme = /^[a-z][a-z0-9+.-]*:/i.exec(input)?.[0].toLowerCase();
  if (scheme && scheme !== "http:" && scheme !== "https:")
    throw new VerificationError("unsupported_protocol");

  if (!base || scheme || input.startsWith("//")) {
    const authority = /^(?:https?:)?\/\/([^/?#]+)/i.exec(input)?.[1];
    if (!authority || (!base && !scheme))
      throw new VerificationError(invalidReason);
    if (authority.includes("@"))
      throw new VerificationError("credentials_not_allowed");
  }

  let url: URL;
  try {
    url = new URL(input, base);
  } catch {
    throw new VerificationError(invalidReason);
  }
  if (url.username || url.password)
    throw new VerificationError("credentials_not_allowed");
  url.hash = "";
  return url;
}

async function pinAddress(url: URL, signal: AbortSignal): Promise<string> {
  const hostname = getHostname(url);
  const family = isIP(hostname);
  if (family) {
    if (!isPublicAddress(hostname, family))
      throw new VerificationError("blocked_address");
    return hostname;
  }
  if (!isPublicHostname(hostname))
    throw new VerificationError("blocked_address");

  const records = await resolveAddresses(hostname, signal).catch(() => {
    throw new VerificationError("dns_failed");
  });
  const firstRecord = records[0];
  if (!firstRecord) throw new VerificationError("dns_failed");
  if (records.some(({ address, family }) => !isPublicAddress(address, family)))
    throw new VerificationError("blocked_address");
  return firstRecord.address;
}

function openResponse(url: URL, address: string, signal: AbortSignal) {
  const secure = url.protocol === "https:";
  const request = secure ? https.request : http.request;
  const hostname = getHostname(url);

  return new Promise<http.IncomingMessage>((resolve, reject) => {
    // The socket takes a numeric address, so it cannot resolve the hostname again.
    // Preserve the original HTTP authority and TLS identity for virtual hosting.
    const outgoing = request(
      {
        hostname: address,
        port: secure ? 443 : 80,
        method: "GET",
        path: url.pathname + url.search,
        headers: { host: url.host, "accept-encoding": "identity" },
        ...(secure && {
          servername: isIP(hostname) ? "" : hostname,
          rejectUnauthorized: true,
        }),
        agent: false,
        maxHeaderSize: maxHeaderBytes,
        signal,
      },
      resolve,
    );
    outgoing.once("error", (error: NodeJS.ErrnoException) => {
      reject(
        error.code === "HPE_HEADER_OVERFLOW"
          ? new VerificationError("response_too_large")
          : error,
      );
    });
    outgoing.once("information", () => {
      reject(new VerificationError("invalid_response"));
      outgoing.destroy();
    });
    outgoing.once("upgrade", (_response, socket) => {
      socket.destroy();
      reject(new VerificationError("invalid_response"));
    });
    outgoing.end();
  });
}

async function checkResponseBody(response: http.IncomingMessage) {
  let bytes = 0;
  // Count wire body bytes without buffering or decompressing untrusted content.
  for await (const chunk of response as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) throw new VerificationError("response_too_large");
  }
  if (!response.complete) throw new VerificationError("invalid_response");
}

/**
 * Collect reachability evidence for one submitted deployment URL.
 * A successful probe only establishes that the URL served a bounded 2xx response.
 * HTTP status and TLS describe the latest response headers received.
 * Unparseable URLs and URLs with credentials produce a reason without a URL record.
 */
export async function verifyDeployment(input: {
  url: string;
  candidateProfileId: string;
  collectionRunId: string;
  beforeRequest?: () => Promise<void>;
  signal?: AbortSignal;
}): Promise<DeploymentVerificationResult> {
  const candidateProfileId = IdSchema.parse(input.candidateProfileId);
  const collectionRunId = IdSchema.parse(input.collectionRunId);
  const startedAt = performance.now();
  const checkDeadline = (signal: AbortSignal) => {
    signal.throwIfAborted();
    if (performance.now() - startedAt >= timeoutMs)
      throw new VerificationError("timeout");
  };

  let recordedUrl: string | null = null;
  let httpStatus: number | null = null;
  let hasSsl = false;
  let failureReason: FailureReason | null = null;
  let retryAt: string | undefined;

  try {
    let target = parseTarget(input.url);
    // Query strings and fragments may contain secrets and are excluded from evidence.
    recordedUrl = target.origin + target.pathname;
    await withRequestTimeout(
      timeoutMs,
      async (requestSignal) => {
        const signal = input.signal
          ? AbortSignal.any([requestSignal, input.signal])
          : requestSignal;
        const visited = new Set<string>();
        for (let redirects = 0; ; redirects++) {
          checkDeadline(signal);
          // WHATWG URL removes explicit protocol-default ports during parsing.
          if (target.port) throw new VerificationError("unsafe_port");
          if (visited.has(target.href))
            throw new VerificationError("redirect_loop");
          visited.add(target.href);

          await input.beforeRequest?.();
          checkDeadline(signal);
          const address = await pinAddress(target, signal);
          await input.beforeRequest?.();
          checkDeadline(signal);
          const response = await openResponse(target, address, signal);
          try {
            checkDeadline(signal);
            const status = response.statusCode;
            if (!status || status < 200 || status > 599)
              throw new VerificationError("invalid_response");

            httpStatus = status;
            hasSsl = target.protocol === "https:";
            if (status === 429 || status === 503) {
              const headers = new Headers();
              const retryAfter = response.headers["retry-after"];
              if (retryAfter) headers.set("retry-after", retryAfter);
              const now = Date.now();
              const time =
                retryAfterTime(headers, now) ||
                (status === 429 ? now + 60_000 : 0);
              if (time) retryAt = new Date(time).toISOString();
            }
            if (Number(response.headers["content-length"]) > maxBodyBytes)
              throw new VerificationError("response_too_large");

            if (redirectStatuses.has(status)) {
              if (redirects === maxRedirects)
                throw new VerificationError("too_many_redirects");
              const locations = response.headersDistinct.location;
              if (locations?.length !== 1)
                throw new VerificationError("invalid_redirect");
              target = parseTarget(locations[0], target);
              continue;
            }

            if (status >= 300) throw new VerificationError("http_status");
            await checkResponseBody(response);
            checkDeadline(signal);
            return;
          } finally {
            response.destroy();
          }
        }
      },
      () => new VerificationError("timeout"),
    );
  } catch (error) {
    failureReason =
      error instanceof VerificationError ? error.reason : "request_failed";
  }

  const verifiedAt = new Date().toISOString();
  return {
    verification: recordedUrl
      ? DeploymentVerificationSchema.parse({
          id: randomUUID(),
          candidateProfileId,
          collectionRunId,
          url: recordedUrl,
          isReachable: failureReason === null,
          httpStatus,
          responseTimeMs: Math.round(performance.now() - startedAt),
          hasSsl,
          verifiedAt,
          createdAt: verifiedAt,
        })
      : null,
    failureReason,
    ...(retryAt ? { retryAt } : {}),
  };
}
