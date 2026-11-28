import http from "node:http";
import https from "node:https";
import { Duplex } from "node:stream";
import { DeploymentVerificationSchema } from "@devrank/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyDeployment } from "../src/collectors/deployment";

const dns = vi.hoisted(() => ({
  resolve4: vi.fn<(hostname: string) => Promise<string[]>>(),
  resolve6: vi.fn<(hostname: string) => Promise<string[]>>(),
  cancel: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = dns.resolve4;
    resolve6 = dns.resolve6;
    cancel = dns.cancel;
  },
}));

const publicIpv4 = "93.184.216.34";
const publicIpv6 = "2606:4700:4700::1111";
const okResponse = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK";
const responses: Array<string | ((socket: Duplex) => void)> = [];
const sockets: Duplex[] = [];
const connections: https.RequestOptions[] = [];
const requests: string[] = [];

// Exercise the real Node client and HTTP parser without opening any network sockets.
function connectOffline(options: https.RequestOptions) {
  connections.push(options);
  const reply = responses.shift();
  let outbound = "";
  let requestReceived = false;
  const socket = new Duplex({
    read() {},
    write(chunk: Buffer, _encoding, callback) {
      outbound += chunk.toString();
      callback();
      if (requestReceived || !outbound.includes("\r\n\r\n")) return;
      requestReceived = true;
      requests.push(outbound);
      process.nextTick(() => {
        if (socket.destroyed) return;
        if (typeof reply === "function") {
          reply(socket);
        } else if (reply) {
          socket.push(reply);
          socket.push(null);
        }
      });
    },
  });
  sockets.push(socket);
  return socket;
}

function verify(url: string) {
  return verifyDeployment({
    url,
    candidateProfileId: "candidate",
    collectionRunId: "run",
  });
}

function redirect(location: string, status = 302) {
  return (
    "HTTP/1.1 " + status + " Redirect\r\nLocation: " + location + "\r\n\r\n"
  );
}

beforeEach(() => {
  dns.resolve4.mockReset().mockResolvedValue([publicIpv4]);
  dns.resolve6.mockReset().mockResolvedValue([publicIpv6]);
  dns.cancel.mockReset();
  vi.spyOn(http.Agent.prototype, "createConnection").mockImplementation(
    connectOffline,
  );
  vi.spyOn(https.Agent.prototype, "createConnection").mockImplementation(
    connectOffline,
  );
});

afterEach(() => {
  for (const socket of sockets) socket.destroy();
  sockets.length = 0;
  connections.length = 0;
  responses.length = 0;
  requests.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("deployment verification", () => {
  it("pins a public HTTPS connection and returns a normalized evidence record", async () => {
    responses.push(okResponse);

    const result = await verify(
      " HTTPS://DEMO.example.test:443/a/../app?token=secret#fragment ",
    );

    expect(result.failureReason).toBeNull();
    expect(
      DeploymentVerificationSchema.parse(result.verification),
    ).toMatchObject({
      candidateProfileId: "candidate",
      collectionRunId: "run",
      url: "https://demo.example.test/app",
      isReachable: true,
      httpStatus: 200,
      responseTimeMs: expect.any(Number),
      hasSsl: true,
    });
    expect(dns.resolve4).toHaveBeenCalledExactlyOnceWith("demo.example.test.");
    expect(dns.resolve6).toHaveBeenCalledExactlyOnceWith("demo.example.test.");
    expect(connections).toMatchObject([
      {
        host: publicIpv4,
        port: 443,
        servername: "demo.example.test",
        rejectUnauthorized: true,
      },
    ]);
    expect(requests[0]).toContain("GET /app?token=secret HTTP/1.1\r\n");
    expect(requests[0]).toMatch(/\r\nhost: demo\.example\.test\r\n/i);
    expect(requests[0]).not.toMatch(/\r\n(?:authorization|cookie|referer):/i);
    expect(JSON.stringify(result)).not.toMatch(/secret|fragment/);
  });

  it("supports an IPv6-only DNS name and verifies HTTP on port 80", async () => {
    dns.resolve4.mockRejectedValue(
      Object.assign(new Error(), { code: "ENODATA" }),
    );
    responses.push(okResponse);

    expect(await verify("http://demo.example.test:80")).toMatchObject({
      verification: { isReachable: true, hasSsl: false },
      failureReason: null,
    });
    expect(connections).toMatchObject([{ host: publicIpv6, port: 80 }]);
  });

  it.each([
    ["http://" + publicIpv4, publicIpv4],
    ["https://[" + publicIpv6 + "]", publicIpv6],
  ])("supports validated public IP literals at %s", async (url, address) => {
    responses.push(okResponse);
    expect(await verify(url)).toMatchObject({
      verification: { isReachable: true },
    });
    expect(connections).toMatchObject([{ host: address }]);
    expect(dns.resolve4).not.toHaveBeenCalled();
    expect(dns.resolve6).not.toHaveBeenCalled();
  });

  it.each([
    ["file:///etc/hosts", "unsupported_protocol"],
    ["ftp://demo.example.test", "unsupported_protocol"],
    ["//demo.example.test", "invalid_url"],
    ["http:///demo.example.test", "invalid_url"],
    ["https://[invalid]", "invalid_url"],
    ["http://demo.example.test\\@other.example.test", "invalid_url"],
    ["https://user:password@demo.example.test", "credentials_not_allowed"],
    ["http://@demo.example.test", "credentials_not_allowed"],
    ["http://demo.example.test:443", "unsafe_port"],
    ["https://demo.example.test:80", "unsafe_port"],
    ["http://demo.example.test:6379", "unsafe_port"],
    ["https://demo.example.test:0", "unsafe_port"],
  ])("rejects unsafe URL %s before DNS or TCP", async (url, reason) => {
    const result = await verify(url);
    expect(result.failureReason).toBe(reason);
    expect(JSON.stringify(result)).not.toMatch(/user|password/);
    expect(dns.resolve4).not.toHaveBeenCalled();
    expect(dns.resolve6).not.toHaveBeenCalled();
    expect(connections).toHaveLength(0);
  });

  it.each([
    "localhost.",
    "alias.localhost",
    "router.home.arpa",
    "0.0.0.0",
    "127.0.0.13",
    "0x7f000001",
    "017700000001",
    "2130706433",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.0.1",
    "100.100.100.200",
    "192.0.2.1",
    "198.19.0.1",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
    "169.254.169.254",
    "169.254.170.2",
    "168.63.129.16",
    "metadata.google.internal.",
    "[::]",
    "[::1]",
    "[::ffff:127.0.0.1]",
    "[::ffff:169.254.169.254]",
    "[fd00:ec2::254]",
    "[fe80::1]",
    "[fec0::1]",
    "[ff02::1]",
    "[64:ff9b::a9fe:a9fe]",
    "[2001::1]",
    "[2002:7f00:1::1]",
    "[2001:db8::1]",
    "[2001:4e00::1]",
    "[3000::1]",
    "[3fff::1]",
  ])(
    "blocks non-public destination %s without connecting",
    async (hostname) => {
      expect(await verify("http://" + hostname + "/")).toMatchObject({
        verification: { isReachable: false, httpStatus: null, hasSsl: false },
        failureReason: "blocked_address",
      });
      expect(dns.resolve4).not.toHaveBeenCalled();
      expect(dns.resolve6).not.toHaveBeenCalled();
      expect(connections).toHaveLength(0);
    },
  );

  it.each([
    [[publicIpv4, "192.168.1.5"], [publicIpv6]],
    [[publicIpv4], [publicIpv6, "fd00::1"]],
    [[publicIpv4], ["::ffff:127.0.0.1"]],
    [[publicIpv4], [publicIpv4]],
    [["169.254.169.254"], []],
  ])(
    "rejects a DNS answer set containing a blocked or malformed address",
    async (ipv4, ipv6) => {
      dns.resolve4.mockResolvedValue(ipv4);
      dns.resolve6.mockResolvedValue(ipv6);

      expect(await verify("https://demo.example.test")).toMatchObject({
        failureReason: "blocked_address",
      });
      expect(connections).toHaveLength(0);
    },
  );

  it("fails closed when one DNS family errors even if the other has a public answer", async () => {
    dns.resolve6.mockRejectedValue(
      Object.assign(new Error("private resolver details"), {
        code: "ESERVFAIL",
      }),
    );
    const result = await verify("https://demo.example.test");
    expect(result.failureReason).toBe("dns_failed");
    expect(JSON.stringify(result)).not.toContain("private resolver details");
    expect(connections).toHaveLength(0);
  });

  it("rejects names without either address family", async () => {
    dns.resolve4.mockResolvedValue([]);
    dns.resolve6.mockResolvedValue([]);
    expect(await verify("http://demo.example.test")).toMatchObject({
      failureReason: "dns_failed",
    });
    expect(connections).toHaveLength(0);
  });

  it("connects to the pinned IP even when a subsequent lookup would rebind", async () => {
    dns.resolve4
      .mockResolvedValueOnce([publicIpv4])
      .mockResolvedValue(["127.0.0.1"]);
    responses.push(okResponse);

    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: { isReachable: true },
    });
    expect(dns.resolve4).toHaveBeenCalledTimes(1);
    expect(connections).toMatchObject([{ host: publicIpv4 }]);
  });

  it("re-resolves a hostname on redirect and blocks a new private answer", async () => {
    dns.resolve4
      .mockResolvedValueOnce([publicIpv4])
      .mockResolvedValueOnce(["10.0.0.1"]);
    responses.push(redirect("/next"));

    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: { isReachable: false, httpStatus: 302 },
      failureReason: "blocked_address",
    });
    expect(dns.resolve4).toHaveBeenCalledTimes(2);
    expect(connections).toHaveLength(1);
    expect(sockets[0].destroyed).toBe(true);
  });

  it("follows three redirects with new DNS validation and pinning at each hop", async () => {
    dns.resolve4
      .mockResolvedValueOnce([publicIpv4])
      .mockResolvedValue(["1.1.1.1"]);
    responses.push(
      redirect("/relative", 301),
      redirect("//other.example.test/path", 307),
      redirect("https://other.example.test/final", 308),
      okResponse,
    );
    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: {
        url: "http://demo.example.test/",
        isReachable: true,
        httpStatus: 200,
        hasSsl: true,
      },
      failureReason: null,
    });
    expect(connections).toMatchObject([
      { host: publicIpv4, port: 80 },
      { host: "1.1.1.1", port: 80 },
      { host: "1.1.1.1", port: 80 },
      { host: "1.1.1.1", port: 443, servername: "other.example.test" },
    ]);
    expect(dns.resolve4.mock.calls.flat()).toEqual([
      "demo.example.test.",
      "demo.example.test.",
      "other.example.test.",
      "other.example.test.",
    ]);
    expect(dns.resolve6.mock.calls).toEqual(dns.resolve4.mock.calls);
  });

  it.each([
    ["//127.1/", "blocked_address"],
    ["http://169.254.169.254/latest/meta-data", "blocked_address"],
    ["https://[::1]/", "blocked_address"],
    ["http://demo.example.test:8080/", "unsafe_port"],
    ["file:///etc/hosts", "unsupported_protocol"],
    ["//user:password@other.example.test", "credentials_not_allowed"],
    ["//", "invalid_redirect"],
  ])("rejects unsafe redirect %s", async (location, reason) => {
    responses.push(redirect(location));
    const result = await verify("https://demo.example.test");

    expect(result).toMatchObject({
      verification: { url: "https://demo.example.test/" },
      failureReason: reason,
    });
    expect(JSON.stringify(result)).not.toContain("password");
    expect(connections).toHaveLength(1);
  });

  it("rejects duplicate or missing Location headers", async () => {
    responses.push(
      "HTTP/1.1 302 Redirect\r\nLocation: /safe\r\nLocation: /other\r\n\r\n",
      "HTTP/1.1 302 Redirect\r\n\r\n",
    );
    for (let index = 0; index < 2; index++) {
      expect(await verify("https://demo.example.test")).toMatchObject({
        failureReason: "invalid_redirect",
      });
    }
    expect(connections).toHaveLength(2);
  });

  it("stops redirect loops after canonicalizing URLs and removing fragments", async () => {
    responses.push(
      redirect("/next"),
      redirect("http://DEMO.example.test:80/#loop"),
    );
    expect(await verify("http://demo.example.test")).toMatchObject({
      failureReason: "redirect_loop",
    });
    expect(connections).toHaveLength(2);
  });

  it("stops at the fourth redirect without resolving its target", async () => {
    responses.push(
      redirect("/one"),
      redirect("/two"),
      redirect("/three"),
      redirect("https://unused.example.test/four"),
    );
    expect(await verify("https://demo.example.test")).toMatchObject({
      failureReason: "too_many_redirects",
    });
    expect(connections).toHaveLength(4);
    expect(dns.resolve4.mock.calls.flat()).not.toContain(
      "unused.example.test.",
    );
  });

  it("records a bounded final HTTP failure without returning upstream content", async () => {
    responses.push("HTTP/1.1 404 Not Found\r\n\r\nprivate response body");
    const result = await verify("https://demo.example.test");
    expect(result).toMatchObject({
      verification: { isReachable: false, httpStatus: 404, hasSsl: true },
      failureReason: "http_status",
    });
    expect(JSON.stringify(result)).not.toContain("private response body");
  });

  it.each([
    "HTTP/1.1 200 OK\r\nContent-Length: 262145\r\n\r\n",
    "HTTP/1.1 200 OK\r\nX-Large: " + "x".repeat(8192) + "\r\n\r\n",
    "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n40001\r\n" +
      "x".repeat(262145) +
      "\r\n0\r\n\r\n",
  ])("rejects an oversized response", async (response) => {
    responses.push(response);
    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: { isReachable: false },
      failureReason: "response_too_large",
    });
    expect(sockets[0].destroyed).toBe(true);
  });

  it("fails closed on a truncated successful response", async () => {
    responses.push("HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\npartial");
    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: { isReachable: false, httpStatus: 200 },
      failureReason: "request_failed",
    });
  });

  it("rejects informational responses even when a final response follows immediately", async () => {
    responses.push("HTTP/1.1 103 Early Hints\r\n\r\n" + okResponse);
    expect(await verify("http://demo.example.test")).toMatchObject({
      verification: { isReachable: false },
      failureReason: "invalid_response",
    });
    expect(sockets[0].destroyed).toBe(true);
  });

  it("discards certificate errors without exposing transport details", async () => {
    responses.push((socket) => {
      socket.destroy(
        Object.assign(new Error("private certificate details"), {
          code: "ERR_TLS_CERT_ALTNAME_INVALID",
        }),
      );
    });
    const result = await verify("https://demo.example.test");

    expect(result).toMatchObject({
      verification: { isReachable: false, hasSsl: false, httpStatus: null },
      failureReason: "request_failed",
    });
    expect(JSON.stringify(result)).not.toContain("private certificate details");
  });

  it("cancels stalled DNS resolution before connecting", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    dns.resolve6.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          dns.cancel.mockImplementation(() =>
            reject(new Error("DNS canceled")),
          );
        }),
    );
    const pending = verify("http://demo.example.test");
    await vi.advanceTimersByTimeAsync(5000);

    expect(await pending).toMatchObject({ failureReason: "timeout" });
    expect(dns.cancel).toHaveBeenCalled();
    expect(connections).toHaveLength(0);
  });

  it.each([
    () => {},
    (socket: Duplex) => {
      socket.push("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nO");
    },
  ])(
    "closes a connection stalled before headers or during the body",
    async (reply) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      responses.push(reply);
      const pending = verify("http://demo.example.test");
      await vi.advanceTimersByTimeAsync(5000);

      expect(await pending).toMatchObject({
        verification: { isReachable: false },
        failureReason: "timeout",
      });
      expect(sockets[0].destroyed).toBe(true);
    },
  );

  it("shares one timeout budget across redirects", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    responses.push(
      (socket) => {
        setTimeout(() => socket.push(redirect("/next")), 4000);
      },
      () => {},
    );
    const pending = verify("http://demo.example.test");
    await vi.advanceTimersByTimeAsync(4000);
    expect(connections).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);

    expect(await pending).toMatchObject({ failureReason: "timeout" });
    expect(sockets.every((socket) => socket.destroyed)).toBe(true);
  });
});
