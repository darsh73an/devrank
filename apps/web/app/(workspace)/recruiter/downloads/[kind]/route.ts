import { downloadRetry } from "../../../../../lib/download-retry";
import { CandidateDiscoveryQuerySchema, IdSchema } from "@devrank/contracts";
import { apiFetch } from "../../../../../lib/api";
import { getSessionToken } from "../../../../../lib/session";
import { recruiterApi } from "../../dashboard/data";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'",
};
const message = (text: string, status: number) =>
  new Response(text, { status, headers });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind } = await params;
  const token = await getSessionToken();
  const query = new URL(request.url).searchParams;
  const fields = Object.fromEntries(query);
  let path: string;
  let filename: string;
  let mime = "text/csv; charset=utf-8";

  if (kind === "candidates") {
    if (!CandidateDiscoveryQuerySchema.strict().safeParse(fields).success)
      return message("Invalid discovery filters.", 400);
    path = `${recruiterApi}/candidates/export.csv?${query}`;
    filename = "candidates.csv";
  } else if (kind === "pipeline" || kind === "resume") {
    const job = IdSchema.safeParse(query.get("jobId"));
    const review = CandidateDiscoveryQuerySchema.pick({
      blindReview: true,
    }).safeParse(
      query.has("blindReview") ? { blindReview: query.get("blindReview") } : {},
    );
    if (!job.success || !review.success)
      return message("Invalid job or review context.", 400);
    const context = new URLSearchParams({
      jobId: job.data,
      blindReview: String(review.data.blindReview ?? false),
    });
    if (kind === "pipeline") {
      path = `${recruiterApi}/jobs/${job.data}/pipeline/export.csv?blindReview=${context.get("blindReview")}`;
      filename = "pipeline.csv";
    } else {
      const candidate = IdSchema.safeParse(query.get("candidate"));
      if (!candidate.success) return message("Resume unavailable.", 404);
      path = `${recruiterApi}/candidates/${candidate.data}/resume?${context}`;
      filename = "resume.pdf";
      mime = "application/pdf";
    }
  } else {
    return message("Download unavailable.", 404);
  }

  try {
    const upstream = await apiFetch(path, token);
    const retry = downloadRetry(upstream, headers);
    if (retry) return retry;
    if (!upstream.ok) {
      return message(
        upstream.status === 401
          ? "Sign in again to download."
          : "This download is unavailable.",
        upstream.status,
      );
    }
    const type = upstream.headers
      .get("Content-Type")
      ?.split(";")[0]
      ?.toLowerCase();
    if (type !== mime.split(";")[0])
      return message("This download is unavailable.", 502);
    const truncated = upstream.headers.get("X-Export-Truncated");
    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...(truncated === "true" || truncated === "false"
          ? { "X-Export-Truncated": truncated }
          : {}),
      },
    });
  } catch {
    return message("This download is temporarily unavailable.", 503);
  }
}
