"use client";

import { WorkspaceNav } from "./WorkspaceNav";
import Link from "./GuardedLink";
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
    <WorkspaceNav label="Candidate navigation">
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
    </WorkspaceNav>
  );
}
