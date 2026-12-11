import { WorkspaceHeader } from "../../../components/nav/WorkspaceHeader";
import { CandidateNav } from "../../../components/nav/CandidateNav";
import { requireRole } from "../../../lib/session";

export default async function RoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("candidate");
  return (
    <>
      <WorkspaceHeader role="Candidate" />
      <div className="workspace-container workspace-grid">
        <CandidateNav />
        <main id="main-content" tabIndex={-1} className="workspace-content">
          {children}
        </main>
      </div>
    </>
  );
}
