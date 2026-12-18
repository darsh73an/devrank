import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import {
  NOTIFICATION_EVENTS_BY_ROLE,
  type AuthMeResponse,
} from "@devrank/contracts";
import Link from "../../../../components/nav/GuardedLink";
import {
  accountManagementPath,
  accountSettingsApi,
  notificationResponse,
} from "../../../../lib/account-settings";
import { ApiClientError, requestApi } from "../../../../lib/api";
import {
  professionalProfilePath,
  visibilityResponse,
} from "../../../../lib/professional-profile";
import { getAccount, getSessionToken } from "../../../../lib/session";
import { shareStatusResponse } from "../../candidate/dashboard/data";
import {
  accountsResponse,
  capabilitiesResponse,
  candidatePath,
  consentResponse,
  resumeResponse,
} from "../../candidate/onboarding/data";
import { DataManagement } from "./DataManagement";
import { ClerkSettings, GeneralSettings } from "./Identity";
import { AppearanceSettings, NotificationSettings } from "./Preferences";
import { ConnectedSettings, PrivacySettings } from "./PrivacyAndPlatforms";
import { SettingsCard } from "./SettingsCard";
import { sections, SettingsFrame, type SettingsSection } from "./SettingsFrame";
import { SettingsLoadError } from "./SettingsLoadError";

export const metadata: Metadata = {
  title: "Account settings",
  robots: { index: false, follow: false },
};

async function sectionContent(
  section: SettingsSection,
  account: AuthMeResponse,
): Promise<ReactNode> {
  const candidate = account.role === "candidate" && account.candidateProfile;
  switch (section) {
    case "general":
      return <GeneralSettings account={account} />;
    case "security":
      return <ClerkSettings />;
    case "appearance":
      return <AppearanceSettings />;
    case "notifications": {
      const preferences = await requestApi(
        `${accountSettingsApi}/notifications`,
        await getSessionToken(),
        notificationResponse,
      );
      return (
        <NotificationSettings
          initial={preferences}
          available={NOTIFICATION_EVENTS_BY_ROLE[account.role]}
        />
      );
    }
    case "data": {
      const resume =
        candidate &&
        (await requestApi(
          `${candidatePath}/resume/status`,
          await getSessionToken(),
          resumeResponse,
        ).catch((error) => {
          if (!(error instanceof ApiClientError)) throw error;
          return null;
        }));
      return (
        <DataManagement
          retainedProfile={
            account.role === "recruiter" && !!account.candidateProfile
          }
          hasResume={Boolean(resume && resume.hasResume)}
        />
      );
    }
    case "privacy":
    case "connected-accounts": {
      if (!candidate)
        return (
          <SettingsCard
            title={
              section === "privacy" ? "Account privacy" : "Sign-in connections"
            }
          >
            <p className="text-sm text-foreground-muted">
              {account.role === "candidate"
                ? "Set up your developer profile to manage candidate data permissions and linked platforms."
                : section === "privacy"
                  ? account.candidateProfile
                    ? "Developer participation and sharing are disabled. Export your retained data or request removal through Data management."
                    : "You can review your stored information and contact privacy support under Data management."
                  : "Manage the providers you use to sign in to DevRank through Clerk."}
            </p>
            <Link
              className="action action-secondary min-h-9 text-sm"
              href={
                account.role === "candidate"
                  ? "/candidate/onboarding"
                  : section === "privacy"
                    ? "/settings/data"
                    : accountManagementPath
              }
            >
              {account.role === "candidate"
                ? "Set up developer profile"
                : section === "privacy"
                  ? "Open data management"
                  : "Manage sign-in connections"}
            </Link>
          </SettingsCard>
        );
      const token = await getSessionToken();
      if (section === "connected-accounts") {
        const [accounts, capabilities] = await Promise.all([
          requestApi(`${candidatePath}/platforms`, token, accountsResponse),
          requestApi(
            `${candidatePath}/platforms/capabilities`,
            token,
            capabilitiesResponse,
          ),
        ]);
        return (
          <ConnectedSettings initial={accounts} capabilities={capabilities} />
        );
      }
      const [consents, visibility, scorecard] = await Promise.all([
        requestApi(`${candidatePath}/consents`, token, consentResponse),
        requestApi(
          `${professionalProfilePath}/visibility`,
          token,
          visibilityResponse,
        ),
        requestApi(
          `${candidatePath}/scorecard/share`,
          token,
          shareStatusResponse,
        ),
      ]);
      return (
        <PrivacySettings
          initial={consents}
          visibility={visibility}
          scorecard={scorecard}
        />
      );
    }
  }
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section: [key = "general", clerkSection] = [] } = await params;
  if (key !== "profile" && !Object.hasOwn(sections, key)) notFound();
  if (key !== "security" && clerkSection) notFound();

  const account = await getAccount();
  if (key === "profile") {
    redirect(
      account.role === "candidate" && account.candidateProfile
        ? "/candidate/profile"
        : "/settings",
    );
  }

  const section = key as SettingsSection;
  const accountManagement =
    section === "security" && clerkSection !== "security";
  let content: ReactNode;
  try {
    content = await sectionContent(section, account);
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    content = <SettingsLoadError />;
  }

  return (
    <SettingsFrame
      section={section}
      role={account.role}
      accountManagement={accountManagement}
    >
      <div className="space-y-4" key={section}>
        {content}
      </div>
    </SettingsFrame>
  );
}
