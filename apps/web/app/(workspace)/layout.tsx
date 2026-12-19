import { WorkspaceShell } from "../../components/nav/WorkspaceShell";
import { getAccount } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await getAccount();
  return (
    <WorkspaceShell role={account.role} key={account.id}>
      {children}
    </WorkspaceShell>
  );
}
