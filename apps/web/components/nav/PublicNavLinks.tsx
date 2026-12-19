"use client";

import Link from "./GuardedLink";
import { usePathname } from "next/navigation";
import { NavigationDrawer } from "./NavigationDrawer";

const links = [
  { href: "/", label: "Home" },
  { href: "/methodology", label: "Methodology" },
  { href: "/contact", label: "Contact" },
  { href: "/become-a-recruiter", label: "Become a Recruiter" },
];

export function PublicNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return links.map(({ href, label }) => (
    <Link
      href={href}
      key={href}
      prefetch={href === "/become-a-recruiter" ? false : undefined}
      onNavigate={onNavigate}
      className={
        href === "/become-a-recruiter"
          ? "action action-secondary public-recruiter"
          : "nav-link"
      }
      aria-current={
        pathname === href
          ? "page"
          : href !== "/" && pathname.startsWith(href + "/")
            ? "location"
            : undefined
      }
    >
      {label}
    </Link>
  ));
}

export function PublicNavDrawer({ signedIn }: { signedIn: boolean }) {
  return (
    <NavigationDrawer label="DevRank">
      {(close) => (
        <nav className="public-drawer-links" aria-label="Main navigation">
          <PublicNavLinks onNavigate={close} />
          {signedIn && (
            <Link
              href="/workspace"
              prefetch={false}
              className="nav-link"
              onNavigate={close}
            >
              Workspace
            </Link>
          )}
        </nav>
      )}
    </NavigationDrawer>
  );
}
