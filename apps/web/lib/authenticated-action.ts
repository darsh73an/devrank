import type { PlatformErrorReason } from "@devrank/contracts";
import { ApiClientError } from "./api";
import { getSessionToken } from "./session";

export type ActionResult<T> =
  | { data: T }
  | {
      error: string;
      status: number;
      retryAt?: string;
      platformReason?: PlatformErrorReason;
    };

export async function runAuthenticatedAction<T>(
  operation: (token: string) => Promise<T>,
): Promise<ActionResult<T>> {
  const token = await getSessionToken();
  try {
    return { data: await operation(token) };
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    return {
      error:
        error.status === 401
          ? "Your session expired. Sign in again to continue."
          : error.message,
      status: error.status,
      retryAt: error.retryAt,
      ...(error.platformReason && { platformReason: error.platformReason }),
    };
  }
}
