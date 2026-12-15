import { ToastRegion } from "../components/ui/Toast";
import { Suspense } from "react";
import { NavigationFeedback } from "../components/nav/NavigationFeedback";
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { NotificationChanges } from "../lib/notifications";
import { ThemeProvider } from "../lib/theme";
import { clerkConfigured, clerkRoutes } from "../lib/auth-config";
import "./globals.css";

const clerkAppearance = {
  cssLayerName: "clerk",
  variables: {
    borderRadius: "0.5rem",
    colorPrimary: "var(--color-brand)",
    colorPrimaryForeground: "var(--color-brand-foreground)",
    colorBackground: "var(--color-bg-subtle)",
    colorForeground: "var(--color-text)",
    colorMuted: "var(--color-bg-muted)",
    colorMutedForeground: "var(--color-text-muted)",
    colorNeutral: "var(--color-text)",
    colorBorder: "var(--color-border)",
    colorInput: "var(--color-bg)",
    colorInputForeground: "var(--color-text)",
    colorRing: "var(--color-brand)",
    colorModalBackdrop: "var(--color-overlay)",
    colorSuccess: "var(--color-success)",
    colorWarning: "var(--color-warning)",
    colorDanger: "var(--color-error)",
  },
} satisfies NonNullable<
  React.ComponentProps<typeof ClerkProvider>["appearance"]
>;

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
  const content = (
    <ThemeProvider>
      <Suspense fallback={null}>
        <NavigationFeedback />
      </Suspense>
      <NotificationChanges>{children}</NotificationChanges>
      <ToastRegion />
    </ThemeProvider>
  );
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {clerkConfigured ? (
          <ClerkProvider
            {...clerkRoutes}
            afterSignOutUrl="/"
            appearance={clerkAppearance}
          >
            {content}
          </ClerkProvider>
        ) : (
          content
        )}
      </body>
    </html>
  );
}
