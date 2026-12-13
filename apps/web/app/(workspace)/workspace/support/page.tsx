import { Tickets, type TicketParams } from "../../../contact/Tickets";
export default function Page({ searchParams }: { searchParams: TicketParams }) {
  return <Tickets admin searchParams={searchParams} />;
}
