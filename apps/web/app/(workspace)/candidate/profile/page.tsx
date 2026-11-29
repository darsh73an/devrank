import Link from "next/link";
import { requireRole } from "../../../../lib/session";

export const metadata = { title: "Candidate profile" };

export default async function CandidateProfile() {
  const account = await requireRole("candidate");
  const fields = [
    ["Name", account.name],
    ["Email", account.email],
    ["Target role", account.candidateProfile?.targetRole],
    ["Experience", account.candidateProfile?.experienceLevel],
  ];
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-2xl">Candidate profile</h1>
      <Link
        href="/candidate/onboarding?step=profile"
        className="inline-block text-sm font-medium text-accent"
      >
        Edit candidate profile
      </Link>
      <dl className="divide-y divide-line rounded-md border border-line">
        {fields.map(([label, value]) => (
          <div
            key={label}
            className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[9rem_1fr]"
          >
            <dt className="font-medium">{label}</dt>
            <dd className="break-words text-foreground-muted">
              {value ?? "Not provided"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
