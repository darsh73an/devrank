"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MobileWorkspaceMenu } from "./MobileWorkspaceMenu";
import Link from "./GuardedLink";
import type { ReactNode } from "react";
import { Icon } from "../ui/Icon";

export function WorkspaceNav({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("workspace-menu-slot")), []);
  const links = (
    <>
      <p className="rail-label">Workspace</p>
      {children}
      <div className="rail-resources">
        <p className="rail-label">Resources</p>
        <Link href="/methodology" className="rail-link">
          <Icon name="file" />
          Methodology
        </Link>
      </div>
    </>
  );
  return (
    <>
      <nav className="workspace-rail" aria-label={label}>
        {links}
      </nav>
      {slot &&
        createPortal(
          <MobileWorkspaceMenu label={label}>{links}</MobileWorkspaceMenu>,
          slot,
        )}
    </>
  );
}
