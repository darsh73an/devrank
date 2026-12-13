import { PublicNav } from "../../../../components/nav/PublicNav";
import { getAccount } from "../../../../lib/session";
import { Tickets, type TicketParams } from "../../../contact/Tickets";
export default async function Page({
  searchParams,
}: {
  searchParams: TicketParams;
}) {
  const account = await getAccount();
  return (
    <>
      <PublicNav signedIn admin={account.role === "admin"} />
      <Tickets admin searchParams={searchParams} />
    </>
  );
}
