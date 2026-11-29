import React from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { ThemeToggle } from "./ThemeToggle";

export function PublicNav({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
      <nav
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between"
        aria-label="Main navigation"
      >
        <Link
          href="/"
          className="text-base font-semibold text-foreground hover:text-accent-hover transition-colors"
        >
          DevRank
        </Link>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {signedIn ? (
            <>
              <Link
                href="/workspace"
                className="rounded-md px-2 py-1.5 text-sm font-medium text-foreground"
              >
                Workspace
              </Link>
              <UserButton />
            </>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="inline-flex items-center rounded-md px-2 sm:px-3 py-1.5 text-sm font-medium text-foreground hover:bg-surface-muted transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex items-center rounded-md px-2 sm:px-3 py-1.5 text-sm font-medium bg-accent text-accent-foreground hover:bg-accent-hover transition-colors"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
