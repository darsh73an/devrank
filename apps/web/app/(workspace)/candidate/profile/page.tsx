import { platformOwnershipStatus } from "@devrank/contracts";
import { PageHeader } from "../../../../components/ui/PageLayout";
import { DEVELOPER_ROLE_METADATA } from "@devrank/contracts";
import { Alert } from "../../../../components/ui";
import { ApiClientError, requestApi } from "../../../../lib/api";
import {
  professionalProfilePath,
  profileResponse,
} from "../../../../lib/professional-profile";
import { getSessionToken, requireRole } from "../../../../lib/session";
import { accountsResponse, candidatePath } from "../onboarding/data";
import { CandidateProfile } from "./CandidateProfile";

export const metadata = { title: "Candidate profile" };

export default async function CandidateProfilePage() {
  const account = await requireRole("candidate");
  const token = await getSessionToken();
  const target = account.candidateProfile?.targetRole;
  try {
    const [profile, verifiedPlatforms] = await Promise.all([
      requestApi(professionalProfilePath, token, profileResponse),
      requestApi(`${candidatePath}/platforms`, token, accountsResponse)
        .then((accounts) =>
          accounts
            .filter(
              (account) => platformOwnershipStatus(account) === "verified",
            )
            .map(({ platform }) => platform),
        )
        .catch((error) => {
          if (!(error instanceof ApiClientError)) throw error;
          return [];
        }),
    ]);
    return (
      <CandidateProfile
        profile={profile}
        targetRole={
          target ? DEVELOPER_ROLE_METADATA[target].label : "Not selected"
        }
        verifiedPlatforms={verifiedPlatforms}
      />
    );
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    return (
      <section className="max-w-xl space-y-4">
        <PageHeader title="Candidate profile" />
        <Alert variant="error">{error.message}</Alert>
        <a
          className="text-sm font-medium text-accent hover:underline"
          href="/candidate/profile"
        >
          Reload profile
        </a>
      </section>
    );
  }
}
