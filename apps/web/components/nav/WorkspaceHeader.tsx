import { SiteHeader } from "./SiteHeader";
import { UserButton } from "@clerk/nextjs";
import { Brand } from "./Brand";
import { ThemeToggle } from "./ThemeToggle";

export function WorkspaceHeader({ role }: { role: "Candidate" | "Recruiter" }) {
  return (
    <SiteHeader>
      <div className="workspace-container flex h-15 items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Brand />
          <span aria-hidden="true" className="h-5 w-px bg-line" />
          <span className="text-sm font-medium text-foreground-muted">
            {role} workspace
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <ThemeToggle />
          <UserButton />
        </div>
      </div>
    </SiteHeader>
  );
}
