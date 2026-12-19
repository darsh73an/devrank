import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
  IsoDateTimeSchema,
  PlatformErrorDetailsSchema,
  type PlatformErrorReason,
  type AcceptRecruiterInvitation,
} from "@devrank/contracts";

const sessionResponse = ApiSuccessResponseSchema(AuthMeResponseSchema);

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryAt?: string,
    public readonly platformReason?: PlatformErrorReason,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiFetch(
  path: string,
  token: string | undefined,
  init?: RequestInit,
) {
  const base = process.env.API_URL || "http://localhost:4000";
  try {
    const headers = new Headers(init?.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const timeout = AbortSignal.timeout(20000);
    return await fetch(new URL(path, base), {
      ...init,
      headers,
      cache: "no-store",
      redirect: "error",
      signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch {
    throw new ApiClientError(
      503,
      "DevRank is temporarily unavailable. Try again.",
    );
  }
}

export async function requestApi<T>(
  path: string,
  token: string | undefined,
  schema: {
    safeParse: (
      body: unknown,
    ) => { success: true; data: { data: T } } | { success: false };
  },
  method = "GET",
  input?: unknown,
  fallback = "DevRank could not complete your request. Try again.",
  visitor: Record<string, string> = {},
) {
  const pdf = input instanceof File;
  const response = await apiFetch(path, token, {
    method,
    headers: {
      ...visitor,
      Accept: "application/json",
      ...(input !== undefined && {
        "Content-Type": pdf ? "application/pdf" : "application/json",
      }),
    },
    body: pdf ? input : input === undefined ? undefined : JSON.stringify(input),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (response.ok) {
    const result = schema.safeParse(body);
    if (result.success) return result.data.data;
  } else {
    const result = ApiErrorResponseSchema.safeParse(body);
    if (result.success) {
      const { code, message, details } = result.data.error;
      const platformReason =
        PlatformErrorDetailsSchema.safeParse(details).data?.reason;
      if (
        response.status >= 500 &&
        !(
          response.status === 502 &&
          code === "EXTERNAL_SERVICE_ERROR" &&
          platformReason === "upstream_unavailable"
        )
      ) {
        throw new ApiClientError(
          response.status,
          fallback,
          undefined,
          undefined,
          result.data.error.requestId,
        );
      }
      const retryAt =
        details && typeof details === "object" && "retryAt" in details
          ? IsoDateTimeSchema.safeParse(details.retryAt).data
          : undefined;
      throw new ApiClientError(
        response.status,
        message,
        retryAt,
        platformReason,
        result.data.error.requestId,
      );
    }
  }
  throw new ApiClientError(response.status, fallback);
}

const sessionFallback = "DevRank could not load your account. Try again.";

export function fetchMe(token: string) {
  return requestApi(
    "/api/v1/auth/me",
    token,
    sessionResponse,
    "GET",
    undefined,
    sessionFallback,
  );
}

export function acceptInvitation(
  token: string,
  input: AcceptRecruiterInvitation,
) {
  return requestApi(
    "/api/v1/auth/invitations/accept",
    token,
    sessionResponse,
    "POST",
    input,
    sessionFallback,
  );
}
