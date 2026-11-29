import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "../lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "DevRank",
    template: "%s — DevRank",
  },
  description:
    "AI-powered developer evaluation and recruitment platform. Evaluate skills, discover talent, and make better hiring decisions.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning>
        <body>
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          <ThemeProvider>{children}</ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
