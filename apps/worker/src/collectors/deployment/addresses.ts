import { Resolver } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// IANA IPv4 special-purpose ranges, plus multicast and Azure's platform IP.
const blockedIpv4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["168.63.129.16", 32],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.31.196.0", 24],
  ["192.52.193.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["192.175.48.0", 24],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedIpv4.addSubnet(address, prefix);
}

// IANA IPv6 global unicast allocations to regional Internet registries.
// Everything else is denied, including mapped IPv4, translation and 6to4.
const allocatedIpv6 = new BlockList();
for (const [address, prefix] of [
  ["2001:200::", 23],
  ["2001:400::", 22],
  ["2001:800::", 21],
  ["2001:1200::", 23],
  ["2001:1400::", 22],
  ["2001:1800::", 22],
  ["2001:1c00::", 22],
  ["2001:2000::", 19],
  ["2001:4000::", 21],
  ["2001:4800::", 22],
  ["2001:4c00::", 23],
  ["2001:5000::", 20],
  ["2001:8000::", 18],
  ["2003::", 18],
  ["2400::", 11],
  ["2600::", 12],
  ["2610::", 23],
  ["2620::", 23],
  ["2630::", 12],
  ["2800::", 12],
  ["2a00::", 11],
  ["2c00::", 12],
] as const) {
  allocatedIpv6.addSubnet(address, prefix, "ipv6");
}
const blockedIpv6 = new BlockList();
blockedIpv6.addSubnet("2001:db8::", 32, "ipv6");
blockedIpv6.addSubnet("2620:4f:8000::", 48, "ipv6");

export function isPublicAddress(address: string, family: number): boolean {
  if (address.includes("%") || isIP(address) !== family) return false;
  if (family === 4) return !blockedIpv4.check(address);
  return (
    family === 6 &&
    allocatedIpv6.check(address, "ipv6") &&
    !blockedIpv6.check(address, "ipv6")
  );
}

export function getHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$|\.$/g, "");
}

export function isPublicHostname(hostname: string): boolean {
  return (
    hostname.includes(".") &&
    !/(?:^|\.)(?:localhost|local|internal|home\.arpa)$/i.test(hostname)
  );
}

async function allowMissingRecords(
  query: Promise<string[]>,
): Promise<string[]> {
  try {
    return await query;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENODATA") return [];
    throw error;
  }
}

export async function resolveAddresses(hostname: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const resolver = new Resolver();
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const [ipv4, ipv6] = await Promise.all([
      allowMissingRecords(resolver.resolve4(`${hostname}.`)),
      allowMissingRecords(resolver.resolve6(`${hostname}.`)),
    ]);
    return [
      ...ipv4.map((address) => ({ address, family: 4 })),
      ...ipv6.map((address) => ({ address, family: 6 })),
    ];
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
