import { getAccount, workspacePath } from "../../../../lib/session";
import { redirect } from "next/navigation";
import { PageMain } from "../../../../components/ui/PageLayout";

export default async function ReviewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAccount();
  if (user.role !== "admin") redirect(workspacePath(user));
  return <PageMain className="space-y-5">{children}</PageMain>;
}
