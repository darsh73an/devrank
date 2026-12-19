"use client";

import type { UserRole } from "@devrank/contracts";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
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

function DestinationIcon({
  icon,
  label,
}: {
  icon: React.ComponentProps<typeof Icon>["name"];
  label: string;
}) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status">
      <span className="sr-only">Loading {label}…</span>
      <span className="block size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />
    </span>
  ) : (
    <Icon name={icon} />
  );
}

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
                <DestinationIcon icon={icon} label={label} />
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
  const [historyActive, setHistoryActive] = useState(false);
  useEffect(() => {
    function sync() {
      const active =
        path === "/candidate/dashboard" &&
        location.hash === "#score-progression";
      setHistoryActive(active);
      if (!active) return;
      function reveal() {
        const section = document.getElementById("score-progression");
        if (!section) return false;
        section.focus({ preventScroll: true });
        section.scrollIntoView({ block: "start" });
        return true;
      }
      if (reveal()) return;
      const observer = new MutationObserver(() => {
        if (location.hash !== "#score-progression" || reveal())
          observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return () => observer.disconnect();
    }
    let cleanup = sync();
    function update() {
      cleanup?.();
      cleanup = sync();
    }
    // Next Link updates fragments with pushState, which does not fire hashchange.
    let frame: number;
    function afterNavigation(event: Event) {
      const destination = new URL(
        (event as CustomEvent<string>).detail,
        location.href,
      );
      if (destination.pathname !== path || path !== "/candidate/dashboard")
        return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    window.addEventListener("devrank:navigate", afterNavigation);
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      cleanup?.();
      cancelAnimationFrame(frame);
      window.removeEventListener("devrank:navigate", afterNavigation);
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, [path, search]);
  const groups = workspaceLinks(role, path, search, historyActive);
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

  if (path === "/workspace" && role !== "admin") return children;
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
