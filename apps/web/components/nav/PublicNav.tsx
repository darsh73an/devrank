import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Brand } from "./Brand";
import { ThemeToggle } from "./ThemeToggle";

export function PublicNav({
  signedIn = false,
  minimal = false,
}: {
  signedIn?: boolean;
  minimal?: boolean;
}) {
  return (
    <header className="site-header">
      <nav
        className="site-container flex h-15 items-center justify-between gap-2"
        aria-label="Main navigation"
      >
        <Brand />
        {!minimal && (
          <Link
            href="/methodology"
            className="nav-link mr-auto ml-3 hidden sm:inline-flex"
          >
            Methodology
          </Link>
        )}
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
              <>
                <Link href="/sign-in" className="nav-link">
                  Sign in
                </Link>
                <Link href="/sign-up" className="action action-primary">
                  Get started
                </Link>
              </>
            ))}
        </div>
      </nav>
    </header>
  );
}
