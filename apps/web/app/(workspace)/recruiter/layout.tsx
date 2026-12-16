import { WorkspaceShell } from "../../../components/nav/WorkspaceShell";
import { PageMain } from "../../../components/ui/PageLayout";
import { requireRole } from "../../../lib/session";

export default async function RoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("recruiter");
  return (
    <WorkspaceShell role="recruiter">
      <PageMain>{children}</PageMain>
    </WorkspaceShell>
  );
}
