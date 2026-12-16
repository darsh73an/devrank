import { NotificationBell } from "../notifications/NotificationBell";
import { SiteHeader } from "./SiteHeader";
import Link from "./GuardedLink";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { PublicNavDrawer, PublicNavLinks } from "./PublicNavLinks";
import { ThemeToggle } from "./ThemeToggle";

export function PublicNav({
  signedIn = false,
  minimal = false,
}: {
  signedIn?: boolean;
  minimal?: boolean;
}) {
  return (
    <SiteHeader>
      <div className="site-container public-topbar">
        <div className="public-brand">
          {!minimal && <PublicNavDrawer signedIn={signedIn} />}
          <Brand />
        </div>
        {!minimal && (
          <nav className="public-nav-links" aria-label="Main navigation">
            <PublicNavLinks />
          </nav>
        )}
        <div className="workspace-controls">
          <ThemeToggle />
          {signedIn ? (
            <>
              <NotificationBell />
              <Link href="/workspace" className="nav-link public-workspace">
                Workspace
              </Link>
              <AccountMenu />
            </>
          ) : (
            !minimal && (
              <Link href="/sign-in" className="nav-link">
                Sign in
              </Link>
            )
          )}
        </div>
      </div>
    </SiteHeader>
  );
}
