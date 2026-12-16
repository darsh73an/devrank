"use server";
import { isIP } from "node:net";
import { ticketReference } from "@devrank/contracts";
import { auth } from "@clerk/nextjs/server";
import { clerkConfigured } from "../../lib/auth-config";
import { apiFetch } from "../../lib/api";
import { getSessionToken } from "../../lib/session";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function submitSupport(data: FormData, key: string) {
  try {
    const session = clerkConfigured ? await auth() : null;
    const token = session?.userId ? await session.getToken() : undefined;
    if (session?.userId && !token)
      return { error: "Sign in again before submitting." };
    // Enable only when the ingress replaces this header on every request.
    const clientIp =
      !token && process.env.TRUST_EDGE_CLIENT_IP === "1"
        ? (await headers()).get("x-devrank-client-ip")?.trim()
        : undefined;
    const response = await apiFetch("/api/v1/support", token ?? undefined, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(clientIp && isIP(clientIp) && !clientIp.includes("%")
          ? { "X-Forwarded-For": clientIp }
          : {}),
      },
      body: JSON.stringify({ ...Object.fromEntries(data), submissionKey: key }),
    });
    const body = await response.json();
    if (!response.ok)
      return { error: body?.error?.message ?? "Submission failed. Try again." };
    const reference = ticketReference.safeParse(body?.data?.reference);
    return reference.success
      ? { reference: reference.data }
      : { error: "The ticket could not be confirmed. Try again." };
  } catch {
    return { error: "Support is temporarily unavailable. Please try again." };
  }
}
export async function updateTicket(
  admin: boolean,
  reference: string,
  data: FormData,
) {
  ticketReference.parse(reference);
  const path = admin ? "/workspace/support" : "/contact/tickets";
  const token = await getSessionToken();
  const reply = data.has("message");
  const response = await apiFetch(
    "/api/v1/" +
      (admin ? "admin/" : "") +
      "support/" +
      encodeURIComponent(reference) +
      (reply ? "/replies" : ""),
    token,
    {
      method: reply ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        reply
          ? { message: data.get("message") }
          : { status: data.get("status"), priority: data.get("priority") },
      ),
    },
  );
  if (!response.ok)
    throw Error("The ticket could not be updated. Refresh and try again.");
  revalidatePath(path);
}
