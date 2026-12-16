import type { ReactNode } from "react";
import {
  PageMain,
  PageHeader,
  SectionHeader,
} from "../../../../components/ui/PageLayout";
import type { UserRole } from "@devrank/contracts";
import { WorkspaceShell } from "../../../../components/nav/WorkspaceShell";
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
      "Choose which updates appear in your DevRank notification inbox.",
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
  const links = (
    <nav aria-label="Settings sections" className="grid gap-1">
      {Object.entries(sections).map(([id, item]) => (
        <Link
          key={id}
          href={item.href}
          aria-current={section === id ? "page" : undefined}
          className="flex min-h-11 items-center gap-2 rounded-md border border-transparent px-3 text-sm font-medium text-foreground-muted hover:bg-surface-muted aria-[current=page]:border-line aria-[current=page]:bg-surface-muted aria-[current=page]:text-foreground [&_svg]:shrink-0 [&[aria-current=page]_svg]:text-accent"
        >
          <Icon name={item.icon} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
  return (
    <WorkspaceShell role={role}>
      <PageMain className="space-y-5">
        <PageHeader
          title="Account settings"
          description="Manage your identity, privacy and preferences."
        />
        <div className="grid items-start gap-4 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-7">
          <aside className="ui-card hidden p-2 lg:sticky lg:top-[calc(var(--site-header-height,60px)+1rem)] lg:block">
            {links}
          </aside>
          <details key={section} className="ui-card group lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              <span className="flex flex-wrap gap-x-2">
                <span className="text-foreground-muted">Section</span>
                {sections[section].label}
              </span>
              <Icon
                name="chevron"
                className="shrink-0 rotate-90 group-open:-rotate-90"
              />
            </summary>
            <div className="border-t border-line p-2">{links}</div>
          </details>
          <section
            className="min-w-0 space-y-4"
            aria-labelledby="settings-section-title"
          >
            <header>
              <SectionHeader id="settings-section-title">
                {accountManagement
                  ? "Account information"
                  : sections[section].label}
              </SectionHeader>
              <p className="mt-1 text-sm text-foreground-muted">
                {accountManagement
                  ? "Manage your identity and connected sign-in methods with Clerk."
                  : sections[section].description}
              </p>
            </header>
            {children}
          </section>
        </div>
      </PageMain>
    </WorkspaceShell>
  );
}
