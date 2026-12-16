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
      {account.role !== "admin" && <PublicNav signedIn />}
      <Tickets admin searchParams={searchParams} />
    </>
  );
}
