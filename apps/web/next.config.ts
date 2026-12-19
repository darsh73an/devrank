import { requireDeployment } from "@devrank/contracts";
import type { NextConfig } from "next";

requireDeployment("web", process.env);

const sharedProfileHeaders = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: { position: "bottom-right" },
  async headers() {
    return [
      {
        source: "/recruiter/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      { source: "/scorecards/:token", headers: sharedProfileHeaders },
      { source: "/profiles/:publicId", headers: sharedProfileHeaders },
      { source: "/notifications", headers: sharedProfileHeaders },
      { source: "/settings/:path*", headers: sharedProfileHeaders },
    ];
  },
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
