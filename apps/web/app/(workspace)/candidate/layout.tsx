import { WorkspaceShell } from "../../../components/nav/WorkspaceShell";
import { PageMain } from "../../../components/ui/PageLayout";
import { requireRole } from "../../../lib/session";

export default async function RoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("candidate");
  return (
    <WorkspaceShell role="candidate">
      <PageMain>{children}</PageMain>
    </WorkspaceShell>
  );
}
