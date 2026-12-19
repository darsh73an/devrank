import { downloadRetry } from "../../../../../lib/download-retry";
import { CandidateReportQuerySchema } from "@devrank/contracts";
import { apiFetch } from "../../../../../lib/api";
import { getSessionToken } from "../../../../../lib/session";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'",
};

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  if (!CandidateReportQuerySchema.safeParse(Object.fromEntries(query)).success)
    return new Response("Invalid assessment selection.", {
      status: 400,
      headers,
    });
  const token = await getSessionToken();
  try {
    const upstream = await apiFetch(
      `/api/v1/report/assessment.pdf?${query}`,
      token,
    );
    const retry = downloadRetry(upstream, headers);
    if (retry) return retry;
    if (upstream.status === 409) {
      const result = await upstream.json().catch(() => null);
      const message = result?.error?.message;
      return new Response(
        typeof message === "string"
          ? message
          : "Verify ownership and run a fresh evaluation.",
        {
          status: 409,
          headers,
        },
      );
    }
    if (
      !upstream.ok ||
      upstream.headers.get("Content-Type") !== "application/pdf"
    )
      return new Response("Assessment download is unavailable.", {
        status: upstream.ok ? 502 : upstream.status,
        headers,
      });
    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="devrank-assessment.pdf"',
      },
    });
  } catch {
    return new Response("Assessment download is temporarily unavailable.", {
      status: 503,
      headers,
    });
  }
}
