/**
 * DevRank typed API client.
 *
 * Uses the backend's standard error/success envelope shapes from @devrank/contracts.
 * Types are inlined here to avoid bundling backend-only Zod schemas into the client.
 */

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiError;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  requestId?: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

function getApiBase(): string {
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const base = getApiBase();
  const url = `${base}${path}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch (err) {
    throw new NetworkError(
      err instanceof Error ? err.message : "Network request failed",
    );
  }

  if (response.status === 401) {
    throw new ApiClientError(
      "UNAUTHORIZED",
      "Session expired. Please sign in again.",
      401,
    );
  }

  if (response.status === 403) {
    throw new ApiClientError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
      403,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiClientError(
      "INTERNAL_ERROR",
      `Unexpected response from server (status ${response.status})`,
      response.status,
    );
  }

  const envelope = body as ApiResponse<T>;

  if (!response.ok || envelope.success === false) {
    const err = (envelope as ApiErrorResponse).error;
    throw new ApiClientError(
      err?.code ?? "INTERNAL_ERROR",
      err?.message ?? `Request failed with status ${response.status}`,
      response.status,
      err?.details,
    );
  }

  return (envelope as ApiSuccessResponse<T>).data;
}

// --- Auth types ---
export interface AuthMeResponse {
  id: string;
  clerkUserId: string;
  email: string | null;
  name: string | null;
  role: "candidate" | "recruiter" | "admin";
  onboardingComplete: boolean;
  candidateProfile: {
    id: string;
    targetRole: string | null;
    experienceLevel: string | null;
    collectionStatus: string;
  } | null;
  recruiterProfile: {
    id: string;
    companyName: string | null;
    title: string | null;
  } | null;
}

// --- API functions ---

export async function fetchMe(token: string): Promise<AuthMeResponse> {
  return request<AuthMeResponse>("/api/v1/auth/me", { method: "GET" }, token);
}

export async function selectRole(
  token: string,
  role: "candidate" | "recruiter",
  invitationToken?: string,
): Promise<AuthMeResponse> {
  return request<AuthMeResponse>(
    "/api/v1/auth/me",
    {
      method: "POST",
      body: JSON.stringify({ role, invitationToken }),
    },
    token,
  );
}

export async function fetchCandidateProfile(token: string): Promise<{
  id: string;
  targetRole: string | null;
  bio: string | null;
  location: string | null;
  deploymentUrls: string[];
  experienceLevel: string | null;
  portfolioUrl: string | null;
  collectionStatus: string;
  createdAt: string;
  updatedAt: string;
}> {
  return request("/api/v1/candidate/profile", { method: "GET" }, token);
}

export { request };
