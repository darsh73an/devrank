import type { Metadata } from "next";
import { getAccount } from "../../../lib/session";
import { Inbox } from "./Inbox";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const account = await getAccount();
  return <Inbox key={account.id} />;
}
