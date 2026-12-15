import type { ReactNode } from "react";
import type { UserRole } from "@devrank/contracts";
import { PublicNav } from "../../../../components/nav/PublicNav";
import Link from "../../../../components/nav/GuardedLink";
import { Icon, type IconName } from "../../../../components/ui/Icon";
import { securityPath } from "../../../../lib/account-settings";

export const sections = {
  general: {
    label: "General",
    href: "/settings",
    icon: "user",
    description: "Review your DevRank account and manage your identity.",
  },
  security: {
    label: "Security",
    href: securityPath,
    icon: "shield",
    description: "Manage sign-in methods and devices with Clerk.",
  },
  privacy: {
    label: "Privacy",
    href: "/settings/privacy",
    icon: "lock",
    description: "Choose how DevRank collects and shares your information.",
  },
  "connected-accounts": {
    label: "Connected accounts",
    href: "/settings/connected-accounts",
    icon: "git",
    description: "Manage developer platforms linked to your account.",
  },
  notifications: {
    label: "Notifications",
    href: "/settings/notifications",
    icon: "inbox",
    description:
      "Choose which updates you want to receive when delivery becomes available.",
  },
  appearance: {
    label: "Appearance",
    href: "/settings/appearance",
    icon: "spark",
    description: "Choose how DevRank looks on this browser.",
  },
  data: {
    label: "Data management",
    href: "/settings/data",
    icon: "file",
    description: "Download your information or submit a privacy request.",
  },
} as const satisfies Record<
  string,
  { label: string; href: string; icon: IconName; description: string }
>;

export type SettingsSection = keyof typeof sections;

const roleLabels = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Admin",
} satisfies Record<UserRole, string>;

export function SettingsFrame({
  section,
  role,
  accountManagement,
  children,
}: {
  section: SettingsSection;
  role: UserRole;
  accountManagement?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <PublicNav signedIn minimal admin={role === "admin"} />
      <main
        id="main-content"
        className="site-container min-h-[70vh] max-w-6xl py-6 sm:py-9"
      >
        <header className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4 sm:mb-7">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Account settings
          </h1>
          <span className="rounded-md border border-line px-2 py-1 text-xs font-medium text-foreground-muted">
            {roleLabels[role]}
          </span>
        </header>
        <div className="grid items-start gap-5 md:grid-cols-[12rem_minmax(0,1fr)] lg:gap-9">
          <nav
            aria-label="Settings sections"
            className="grid grid-cols-2 gap-1 md:sticky md:top-[calc(var(--site-header-height,60px)+1rem)] md:grid-cols-1"
          >
            {Object.entries(sections).map(([id, item]) => (
              <Link
                key={id}
                href={item.href}
                aria-current={section === id ? "page" : undefined}
                className="flex min-h-10 items-center gap-2 rounded-md border border-transparent px-2 text-sm font-medium text-foreground-muted hover:bg-surface-muted aria-[current=page]:border-line aria-[current=page]:bg-surface aria-[current=page]:text-foreground [&_svg]:shrink-0 [&[aria-current=page]_svg]:text-accent"
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            ))}
          </nav>
          <section
            className="min-w-0 space-y-4"
            aria-labelledby="settings-section-title"
          >
            <header>
              <h2
                id="settings-section-title"
                className="text-xl font-semibold tracking-tight"
              >
                {accountManagement
                  ? "Account information"
                  : sections[section].label}
              </h2>
              <p className="mt-1 text-sm text-foreground-muted">
                {accountManagement
                  ? "Manage your identity and connected sign-in methods with Clerk."
                  : sections[section].description}
              </p>
            </header>
            {children}
          </section>
        </div>
      </main>
    </>
  );
}
