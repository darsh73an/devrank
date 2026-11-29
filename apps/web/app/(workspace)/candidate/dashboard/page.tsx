import Link from "next/link";
import { requireRole } from "../../../../lib/session";

export const metadata = { title: "Candidate dashboard" };

export default async function CandidateDashboard() {
  const account = await requireRole("candidate");
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl">Candidate dashboard</h1>
      <div className="rounded-md border border-slate-200 px-4 py-3 dark:border-slate-700">
        <h2 className="text-sm font-semibold">Developer profile</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {account.candidateProfile?.targetRole
            ? `Target role: ${account.candidateProfile.targetRole}`
            : "No target role selected."}
        </p>
        <Link
          href="/candidate/onboarding"
          className="mt-3 inline-block text-sm font-medium text-blue-700 dark:text-blue-300"
        >
          Continue evaluation setup
        </Link>
      </div>
    </section>
  );
}
