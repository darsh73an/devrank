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
        className="site-container flex min-h-15 flex-wrap py-2 items-center justify-between gap-2"
        aria-label="Main navigation"
      >
        <Brand />
        {!minimal && (
          <div className="order-last flex w-full flex-wrap items-center gap-x-3 gap-y-1 sm:order-none sm:w-auto sm:mr-auto">
            <Link href="/" className="nav-link">
              Home
            </Link>
            <Link href="/methodology" className="nav-link">
              Methodology
            </Link>
            <Link href="/contact" className="nav-link">
              Contact Us
            </Link>
            <a href="/become-a-recruiter" className="action action-primary">
              Become a Recruiter
            </a>
          </div>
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
              <Link href="/sign-in" className="nav-link">
                Sign In
              </Link>
            ))}
        </div>
      </nav>
    </header>
  );
}
