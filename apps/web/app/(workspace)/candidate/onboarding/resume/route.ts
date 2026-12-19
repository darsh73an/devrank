import { downloadRetry } from "../../../../../lib/download-retry";
import { apiFetch } from "../../../../../lib/api";
import { getSessionToken } from "../../../../../lib/session";
import { candidatePath } from "../data";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const token = await getSessionToken();
  try {
    const response = await apiFetch(`${candidatePath}/resume`, token);
    const retry = downloadRetry(response, headers);
    if (retry) return retry;
    if (!response.ok)
      return new Response("Resume is unavailable.", {
        status: response.status,
        headers,
      });
    return new Response(response.body, {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="resume.pdf"',
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Resume is temporarily unavailable.", {
      status: 503,
      headers,
    });
  }
}
