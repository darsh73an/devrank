"use client";

import { useAuth } from "@clerk/nextjs";
import { NotificationBell } from "../notifications/NotificationBell";
import { SiteHeader } from "./SiteHeader";
import Link from "./GuardedLink";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { PublicNavDrawer, PublicNavLinks } from "./PublicNavLinks";
import { ThemeToggle } from "./ThemeToggle";

export function SessionNavBar({
  variant,
  initialSignedIn,
}: {
  variant: "full" | "shared";
  initialSignedIn?: boolean;
}) {
  // Static pages such as Methodology have no server session hint.
  const { isLoaded, isSignedIn } = useAuth();
  return (
    <PublicNavBar
      variant={variant}
      signedIn={isLoaded ? isSignedIn : initialSignedIn}
    />
  );
}

export function PublicNavBar({
  signedIn,
  variant,
}: {
  signedIn: boolean | undefined;
  variant: "full" | "shared" | "minimal";
}) {
  const full = variant === "full";
  return (
    <SiteHeader>
      <div className="site-container public-topbar">
        <div className="public-brand">
          {full && <PublicNavDrawer signedIn={signedIn === true} />}
          <Brand />
        </div>
        {full && (
          <nav className="public-nav-links" aria-label="Main navigation">
            <PublicNavLinks />
          </nav>
        )}
        <div className="workspace-controls">
          <ThemeToggle />
          {signedIn && (
            <>
              {full && <NotificationBell />}
              <Link
                href="/workspace"
                prefetch={false}
                className={full ? "nav-link public-workspace" : "nav-link"}
              >
                Workspace
              </Link>
              {full && <AccountMenu />}
            </>
          )}
          {signedIn === false && variant !== "minimal" && (
            <Link href="/sign-in" prefetch={false} className="nav-link">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </SiteHeader>
  );
}
