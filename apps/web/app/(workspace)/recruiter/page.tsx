import { redirect } from "next/navigation";
import { requireRole } from "../../../lib/session";

export default async function Page() {
  await requireRole("recruiter");
  redirect("/recruiter/dashboard");
}
