import { getAccount, workspacePath } from "../../../../lib/session";
import { redirect } from "next/navigation";
import { PublicNav } from "../../../../components/nav/PublicNav";
import Link from "next/link";
export default async function ReviewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAccount();
  if (user.role !== "admin") redirect(workspacePath(user));
  return (
    <>
      <PublicNav signedIn admin />
      <main id="main-content" className="mx-auto max-w-5xl px-4 py-8 space-y-5">
        <Link className="nav-link" href="/workspace">
          Admin workspace
        </Link>
        {children}
      </main>
    </>
  );
}
