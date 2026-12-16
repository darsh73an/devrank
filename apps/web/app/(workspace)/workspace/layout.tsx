import { WorkspaceShell } from "../../../components/nav/WorkspaceShell";
import { getAccount } from "../../../lib/session";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await getAccount();
  return account.role === "admin" ? (
    <WorkspaceShell role="admin">{children}</WorkspaceShell>
  ) : (
    children
  );
}
