import { downloadRetry } from "../../../../lib/download-retry";
import { auth } from "@clerk/nextjs/server";
import {
  accountSettingsApi,
  personalDataFilename,
  personalDataHeaders as headers,
} from "../../../../lib/account-settings";
import { apiFetch } from "../../../../lib/api";
import { clerkConfigured } from "../../../../lib/auth-config";

const message = (text: string, status: number, retryAfter?: string | null) =>
  new Response(text, {
    status,
    headers: { ...headers, ...(retryAfter && { "Retry-After": retryAfter }) },
  });

export async function GET() {
  try {
    const session = clerkConfigured ? await auth() : null;
    const token = session?.userId && (await session.getToken());
    if (!token) return message("Sign in to download your personal data.", 401);

    const upstream = await apiFetch(`${accountSettingsApi}/export`, token);
    const retry = downloadRetry(upstream, headers);
    if (retry) return retry;
    if (upstream.status === 401)
      return message("Sign in again to download your personal data.", 401);
    if (upstream.status === 429) {
      return message(
        "Too many export requests. Wait a minute and try again.",
        429,
        upstream.headers.get("Retry-After"),
      );
    }
    if (
      !upstream.ok ||
      upstream.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    ) {
      return message("Your export is temporarily unavailable. Try again.", 502);
    }
    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${personalDataFilename}"`,
      },
    });
  } catch {
    return message("Your export is temporarily unavailable. Try again.", 503);
  }
}
