import { redirect } from "next/navigation";
import { getAccount, workspacePath } from "../../../../lib/session";
import { Tickets, type TicketParams } from "../../../contact/Tickets";

export default async function Page({
  searchParams,
}: {
  searchParams: TicketParams;
}) {
  const account = await getAccount();
  if (account.role !== "admin" || !account.onboardingComplete) {
    redirect(workspacePath(account));
  }
  return <Tickets admin searchParams={searchParams} />;
}
