import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../ui/Icon";

export function WorkspaceNav({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <nav className="workspace-rail" aria-label={label}>
      <p className="rail-label">Workspace</p>
      {children}
      <div className="rail-resources">
        <p className="rail-label">Resources</p>
        <Link href="/methodology" className="rail-link">
          <Icon name="file" />
          Methodology
        </Link>
      </div>
    </nav>
  );
}
