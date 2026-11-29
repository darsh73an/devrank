import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "../lib/theme";
import { clerkConfigured, clerkRoutes } from "../lib/auth-config";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "DevRank",
    template: "%s — DevRank",
  },
  description:
    "Developer assessments based on verified coding and repository evidence.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const content = <ThemeProvider>{children}</ThemeProvider>;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {clerkConfigured ? (
          <ClerkProvider {...clerkRoutes} afterSignOutUrl="/">
            {content}
          </ClerkProvider>
        ) : (
          content
        )}
      </body>
    </html>
  );
}
