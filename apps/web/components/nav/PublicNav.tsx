import { NotificationBell } from "../notifications/NotificationBell";
import { AdminMenu } from "./AdminMenu";
import { SiteHeader } from "./SiteHeader";
import Link from "./GuardedLink";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { PublicNavLinks } from "./PublicNavLinks";
import { ThemeToggle } from "./ThemeToggle";

export function PublicNav({
  signedIn = false,
  minimal = false,
  admin = false,
}: {
  signedIn?: boolean;
  minimal?: boolean;
  admin?: boolean;
}) {
  return (
    <SiteHeader>
      <nav
        data-admin={admin || undefined}
        className="site-container flex min-h-15 flex-wrap py-2 items-center justify-between gap-2"
        aria-label="Main navigation"
      >
        <Brand />
        {!minimal && <PublicNavLinks />}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {admin && <AdminMenu />}
          <ThemeToggle />
          {signedIn ? (
            <>
              <NotificationBell />
              <Link href="/workspace" className="nav-link">
                Workspace
              </Link>
              <AccountMenu />
            </>
          ) : (
            !minimal && (
              <Link href="/sign-in" className="nav-link">
                Sign In
              </Link>
            )
          )}
        </div>
      </nav>
    </SiteHeader>
  );
}
