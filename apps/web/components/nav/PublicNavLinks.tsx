"use client";

import Link from "./GuardedLink";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Home" },
  { href: "/methodology", label: "Methodology" },
  { href: "/contact", label: "Contact Us" },
];

const recruiterHref = "/become-a-recruiter";

export function PublicNavLinks() {
  const pathname = usePathname();

  function currentPage(href: string) {
    return pathname === href ||
      (href !== "/" && pathname.startsWith(`${href}/`))
      ? "page"
      : undefined;
  }

  return (
    <div className="public-nav-links order-last flex w-full flex-wrap items-center gap-x-3 gap-y-1 sm:order-none sm:w-auto sm:mr-auto">
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className="nav-link"
          aria-current={currentPage(href)}
        >
          {label}
        </Link>
      ))}
      <Link
        prefetch={false}
        href={recruiterHref}
        className="action action-primary"
        aria-current={currentPage(recruiterHref)}
      >
        Become a Recruiter
      </Link>
    </div>
  );
}
