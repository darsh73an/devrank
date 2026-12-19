import { isIP } from "node:net";
import { headers } from "next/headers";

// Only behind an ingress which replaces this header and blocks direct access.
export async function visitorHeaders(): Promise<Record<string, string>> {
  if (process.env.TRUST_EDGE_CLIENT_IP !== "1") return {};
  const ip = (await headers()).get("x-devrank-client-ip")?.trim();
  return ip && isIP(ip) && !ip.includes("%") ? { "X-Forwarded-For": ip } : {};
}
