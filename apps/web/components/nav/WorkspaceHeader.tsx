import { NotificationBell } from "../notifications/NotificationBell";
import { SiteHeader } from "./SiteHeader";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { ThemeToggle } from "./ThemeToggle";

export function WorkspaceHeader({ role }: { role: "Candidate" | "Recruiter" }) {
  return (
    <SiteHeader>
      <div className="workspace-container flex h-15 items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Brand />
          <span
            aria-hidden="true"
            className="hidden lg:block h-5 w-px bg-line"
          />
          <span className="hidden lg:block text-sm font-medium text-foreground-muted">
            {role} workspace
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <div id="workspace-menu-slot" className="lg:hidden" />
          <ThemeToggle />
          <NotificationBell />
          <AccountMenu />
        </div>
      </div>
    </SiteHeader>
  );
}
