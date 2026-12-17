import { PageHeader } from "../../../../components/ui/PageLayout";
import Link from "next/link";
import { Alert } from "../../../../components/ui";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { getSessionToken, requireRole } from "../../../../lib/session";
import { Wizard } from "./Wizard";
import {
  accountsResponse,
  capabilitiesResponse,
  candidatePath,
  consentResponse,
  profileResponse,
  resumeResponse,
  statusResponse,
} from "./data";

export const metadata = { title: "Evaluation setup" };

export default async function CandidateOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  await requireRole("candidate");
  const token = await getSessionToken();
  const { step } = await searchParams;
  try {
    const [profile, accounts, consents, resume, evaluation, capabilities] =
      await Promise.all([
        requestApi(`${candidatePath}/profile`, token, profileResponse),
        requestApi(`${candidatePath}/platforms`, token, accountsResponse),
        requestApi(`${candidatePath}/consents`, token, consentResponse),
        requestApi(`${candidatePath}/resume/status`, token, resumeResponse),
        requestApi(`${candidatePath}/status`, token, statusResponse),
        requestApi(
          `${candidatePath}/platforms/capabilities`,
          token,
          capabilitiesResponse,
        ),
      ]);
    return (
      <Wizard
        {...{
          profile,
          accounts,
          consents,
          resume,
          evaluation,
          capabilities,
          step,
        }}
      />
    );
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    return (
      <section className="max-w-xl space-y-4">
        <PageHeader title="Evaluation setup" />
        <Alert variant="error">{error.message}</Alert>
        <Link
          className="text-sm font-medium text-accent"
          href="/candidate/onboarding"
        >
          Reload evaluation setup
        </Link>
      </section>
    );
  }
}
