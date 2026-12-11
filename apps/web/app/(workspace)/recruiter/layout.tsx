import { WorkspaceHeader } from "../../../components/nav/WorkspaceHeader";
import { requireRole } from "../../../lib/session";

export default async function RoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("recruiter");
  return (
    <>
      <WorkspaceHeader role="Recruiter" />
      <main id="main-content" tabIndex={-1} className="workspace-container">
        {children}
      </main>
    </>
  );
}
