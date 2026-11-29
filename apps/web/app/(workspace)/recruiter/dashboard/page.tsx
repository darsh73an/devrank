import { requireRole } from "../../../../lib/session";

export const metadata = { title: "Recruiter dashboard" };

export default async function RecruiterDashboard() {
  const account = await requireRole("recruiter");
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl">Recruiter dashboard</h1>
      <dl className="divide-y divide-slate-200 rounded-md border border-slate-200 text-sm dark:divide-slate-700 dark:border-slate-700">
        <div className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr]">
          <dt className="font-medium">Company</dt>
          <dd className="break-words text-slate-600 dark:text-slate-400">
            {account.recruiterProfile?.companyName ?? "Not provided"}
          </dd>
        </div>
        <div className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr]">
          <dt className="font-medium">Title</dt>
          <dd className="break-words text-slate-600 dark:text-slate-400">
            {account.recruiterProfile?.title ?? "Not provided"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
