import type { Metadata } from "next";
import { PublicNav } from "../../../components/nav/PublicNav";
import { getAccount } from "../../../lib/session";
import { Inbox } from "./Inbox";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const account = await getAccount();
  return (
    <>
      <PublicNav signedIn admin={account.role === "admin"} />
      <Inbox key={account.id} />
    </>
  );
}
