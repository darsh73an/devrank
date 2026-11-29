"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { clsx } from "clsx";
import { ThemeToggle } from "./ThemeToggle";

const recruiterLinks = [{ href: "/recruiter/dashboard", label: "Dashboard" }];

export function RecruiterNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
      <nav
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between"
        aria-label="Recruiter navigation"
      >
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="text-base font-semibold text-foreground hover:text-accent-hover transition-colors"
          >
            DevRank
          </Link>

          <ul className="hidden sm:flex items-center gap-1" role="list">
            {recruiterLinks.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className={clsx(
                    "inline-flex items-center rounded px-3 py-1.5 text-sm font-medium transition-colors",
                    pathname === href || pathname.startsWith(href + "/")
                      ? "bg-accent-subtle text-accent"
                      : "text-foreground-muted hover:bg-surface-muted",
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserButton />

          <button
            className="sm:hidden rounded-md p-2 text-foreground-muted hover:bg-surface-muted"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            aria-controls="role-nav-mobile"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              {menuOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </nav>

      <div
        id="role-nav-mobile"
        hidden={!menuOpen}
        className="sm:hidden border-t border-line bg-surface px-4 py-2"
      >
        <ul role="list" className="space-y-1">
          {recruiterLinks.map(({ href, label }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={clsx(
                  "flex rounded px-3 py-2 text-sm font-medium transition-colors",
                  pathname === href || pathname.startsWith(href + "/")
                    ? "bg-accent-subtle text-accent"
                    : "text-foreground-muted hover:bg-surface-muted",
                )}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
