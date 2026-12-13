import { SiteHeader } from "./SiteHeader";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Brand } from "./Brand";
import { PublicNavLinks } from "./PublicNavLinks";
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
      <nav
        className="site-container flex min-h-15 flex-wrap py-2 items-center justify-between gap-2"
        aria-label="Main navigation"
      >
        <Brand />
        {!minimal && <PublicNavLinks />}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <ThemeToggle />
          {!minimal &&
            (signedIn ? (
              <>
                <Link href="/workspace" className="nav-link">
                  Workspace
                </Link>
                <UserButton />
              </>
            ) : (
              <Link href="/sign-in" className="nav-link">
                Sign In
              </Link>
            ))}
        </div>
      </nav>
    </SiteHeader>
  );
}
