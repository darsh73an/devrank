"use client";

import type { UserRole } from "@devrank/contracts";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { NotificationBell } from "../notifications/NotificationBell";
import { Icon } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import Link from "./GuardedLink";
import { NavigationDrawer } from "./NavigationDrawer";
import { SiteHeader } from "./SiteHeader";
import { ThemeToggle } from "./ThemeToggle";
import { roleLabels, workspaceLinks } from "./workspace-links";

function WorkspaceLinks({
  groups,
  compact,
  onNavigate,
}: {
  groups: ReturnType<typeof workspaceLinks>;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav className="workspace-links" aria-label="Workspace navigation">
      {groups.map(({ label, links }) => (
        <div className="workspace-link-group" key={label}>
          <p>{label}</p>
          {links.map(({ href, icon, label, current }) => {
            const link = (
              <Link
                href={href}
                prefetch={false}
                className="workspace-link"
                aria-current={current}
                onNavigate={onNavigate}
              >
                <Icon name={icon} />
                <span className="workspace-link-text">{label}</span>
              </Link>
            );
            return compact ? (
              <Tooltip key={href} text={label} focusable={false}>
                {link}
              </Tooltip>
            ) : (
              <div key={href}>{link}</div>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function WorkspaceLayout({
  role,
  children,
}: {
  role: UserRole;
  children: ReactNode;
}) {
  const path = usePathname();
  const search = useSearchParams();
  const [compact, setCompact] = useState(false);
  const groups = workspaceLinks(role, path, search);
  const active = groups
    .flatMap(({ links }) => links)
    .find(({ current }) => current);
  const roleLabel = roleLabels[role];

  useEffect(() => {
    setCompact(localStorage.getItem("devrank-sidebar-compact") === "true");
  }, []);

  function toggleSidebar() {
    localStorage.setItem("devrank-sidebar-compact", String(!compact));
    setCompact(!compact);
  }

  return (
    <div className="workspace-shell" data-compact={compact}>
      <aside className="workspace-sidebar">
        <div className="workspace-sidebar-brand">
          <Brand />
          <p>{roleLabel} workspace</p>
        </div>
        <WorkspaceLinks groups={groups} compact={compact} />
        <div className="workspace-sidebar-footer">
          <Tooltip
            text={compact ? "Expand sidebar" : "Collapse sidebar"}
            focusable={false}
          >
            <button
              className="workspace-link"
              type="button"
              aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleSidebar}
            >
              <Icon name={compact ? "panel-expand" : "panel-collapse"} />
              <span className="workspace-link-text">Collapse sidebar</span>
            </button>
          </Tooltip>
        </div>
      </aside>
      <div className="workspace-body">
        <SiteHeader>
          <div className="workspace-topbar">
            <div className="workspace-mobile-brand">
              <NavigationDrawer label={roleLabel + " workspace"}>
                {(close) => (
                  <WorkspaceLinks groups={groups} onNavigate={close} />
                )}
              </NavigationDrawer>
              <Brand />
            </div>
            <div className="workspace-context">
              <span>{roleLabel}</span>
              {active && (
                <>
                  <Icon name="chevron" />
                  <span>{active.label}</span>
                </>
              )}
            </div>
            <div className="workspace-controls">
              <ThemeToggle />
              <NotificationBell />
              <AccountMenu />
            </div>
          </div>
        </SiteHeader>
        {children}
      </div>
    </div>
  );
}

export function WorkspaceShell({
  role,
  children,
}: {
  role: UserRole;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={children}>
      <WorkspaceLayout role={role}>{children}</WorkspaceLayout>
    </Suspense>
  );
}
