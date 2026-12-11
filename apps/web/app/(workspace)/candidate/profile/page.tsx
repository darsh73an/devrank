import Link from "next/link";
import { Icon } from "../../../../components/ui/Icon";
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
      <header className="page-heading flex flex-wrap items-center justify-between gap-3">
        <h1>Candidate profile</h1>
        <Link
          href="/candidate/onboarding?step=profile"
          className="action action-secondary"
        >
          <Icon name="sliders" /> Edit candidate profile
        </Link>
      </header>
      <dl className="ui-card divide-y divide-line">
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
