import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DevRank",
  description: "AI-powered developer evaluation and recruitment platform.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
