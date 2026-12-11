"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "../ui/Icon";

const links = [
  { href: "/candidate/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/candidate/profile", label: "Profile", icon: "user" },
  { href: "/candidate/onboarding", label: "Evaluation setup", icon: "sliders" },
] satisfies { href: string; label: string; icon: IconName }[];

export function CandidateNav() {
  const pathname = usePathname();
  return (
    <nav className="workspace-rail" aria-label="Candidate navigation">
      {links.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          className="rail-link"
          aria-current={pathname === href ? "page" : undefined}
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
