import type { Metadata } from "next";
import { WorkspaceShell } from "../../../components/nav/WorkspaceShell";
import { getAccount } from "../../../lib/session";
import { Inbox } from "./Inbox";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const account = await getAccount();
  return (
    <WorkspaceShell role={account.role}>
      <Inbox key={account.id} />
    </WorkspaceShell>
  );
}
