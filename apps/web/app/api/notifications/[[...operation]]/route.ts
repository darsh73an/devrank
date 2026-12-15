import { auth } from "@clerk/nextjs/server";
import { IdSchema } from "@devrank/contracts";
import type { NextRequest } from "next/server";
import { apiFetch } from "../../../../lib/api";
import { clerkConfigured } from "../../../../lib/auth-config";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

type Context = { params: Promise<{ operation?: string[] }> };

async function proxy(request: NextRequest, { params }: Context) {
  const { operation = [] } = await params;
  const [id, action] = operation;
  const validId = id !== undefined && IdSchema.safeParse(id).data === id;
  const method = request.method;
  const validPath =
    (method === "GET" &&
      (!operation.length ||
        (operation.length === 1 && id === "unread-count"))) ||
    (method === "PATCH" &&
      ((operation.length === 1 && id === "read-all") ||
        (operation.length === 2 && validId && action === "read"))) ||
    (method === "DELETE" && operation.length === 1 && validId);
  if (!validPath) return new Response(null, { status: 404, headers });
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  // The browser's origin check also works when a reverse proxy rewrites the URL.
  const crossOrigin = site
    ? site !== "same-origin"
    : !!origin && origin !== request.nextUrl.origin;
  if (method !== "GET" && crossOrigin)
    return new Response(null, { status: 403, headers });

  try {
    const session = clerkConfigured ? await auth() : null;
    const token = session?.userId && (await session.getToken());
    if (!token) return new Response(null, { status: 401, headers });

    const path =
      "/api/v1/notifications" +
      (operation.length ? "/" + operation.join("/") : "") +
      request.nextUrl.search;
    const upstream = await apiFetch(path, token, {
      method,
      signal: request.signal,
    });
    const responseHeaders = new Headers(headers);
    for (const key of ["Content-Type", "Retry-After"]) {
      const value = upstream.headers.get(key);
      if (value) responseHeaders.set(key, value);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export { proxy as GET, proxy as PATCH, proxy as DELETE };
