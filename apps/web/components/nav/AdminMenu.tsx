"use client";

import Link from "./GuardedLink";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "../ui/Icon";
import { MobileWorkspaceMenu } from "./MobileWorkspaceMenu";

const destinations = [
  ["/workspace", "Admin workspace", "dashboard"],
  ["/workspace/applications", "Recruiter applications", "briefcase"],
  ["/workspace/support", "Support tickets", "inbox"],
  ["/", "Home", "code"],
  ["/methodology", "Methodology", "file"],
  ["/contact", "Contact Us", "user"],
  ["/become-a-recruiter", "Become a Recruiter", "briefcase"],
] satisfies [string, string, IconName][];

export function AdminMenu() {
  const path = usePathname();
  return (
    <MobileWorkspaceMenu label="Admin navigation">
      {destinations.map(([href, label, icon]) => (
        <Link
          key={href}
          href={href}
          className="rail-link"
          aria-current={
            path === href ||
            (href === "/workspace/applications" && path.startsWith(href + "/"))
              ? "page"
              : undefined
          }
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </MobileWorkspaceMenu>
  );
}
