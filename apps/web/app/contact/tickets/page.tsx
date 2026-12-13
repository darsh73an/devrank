import { Tickets, type TicketParams } from "../Tickets";
export default function Page({ searchParams }: { searchParams: TicketParams }) {
  return <Tickets searchParams={searchParams} />;
}
