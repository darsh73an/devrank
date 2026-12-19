export function downloadRetry(
  upstream: Response,
  headers: Record<string, string>,
) {
  if (upstream.status !== 429 && upstream.status !== 503) return;
  const retry = upstream.headers.get("Retry-After");
  if (!retry) return;
  return new Response("Please wait before retrying the download.", {
    status: upstream.status,
    headers: { ...headers, "Retry-After": retry },
  });
}
