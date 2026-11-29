import { CandidateNav } from "../../../components/nav/CandidateNav";
import { requireRole } from "../../../lib/session";

export default async function RoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("candidate");
  return (
    <>
      <CandidateNav />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
      >
        {children}
      </main>
    </>
  );
}
