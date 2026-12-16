"use client";

import { ClerkFailed, UserProfile, useUser } from "@clerk/nextjs";
import type { AuthMeResponse } from "@devrank/contracts";
import Link from "../../../../components/nav/GuardedLink";
import { RouteSkeleton } from "../../../../components/nav/RouteSkeleton";
import { Alert, Badge } from "../../../../components/ui";
import { Icon } from "../../../../components/ui/Icon";
import { accountManagementPath } from "../../../../lib/account-settings";
import { SettingsCard } from "./SettingsCard";

const accountAction = "action action-secondary min-h-9 text-sm";

export function GeneralSettings({ account }: { account: AuthMeResponse }) {
  const { isLoaded, user } = useUser();
  const primary = user?.primaryEmailAddress;
  const email =
    primary?.verification?.status === "verified" ? primary.emailAddress : null;
  const date = user?.createdAt;
  const name = user?.fullName || account.name;

  return (
    <>
      <SettingsCard title="Account details">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {user?.imageUrl ? (
            /* Clerk provides and hosts the current identity image. */
            <img
              className="size-14 rounded-full border border-line object-cover"
              src={user.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="grid size-14 place-items-center rounded-full border border-line bg-surface-muted text-foreground-muted">
              <Icon name="user" width={22} height={22} />
            </span>
          )}
          <dl className="grid min-w-0 flex-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-foreground-muted">Full name</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">
                {name || "No name set"}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Email address</dt>
              <dd className="flex flex-wrap items-center gap-2 font-medium">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {!isLoaded
                    ? "Loading email…"
                    : email || "No verified primary email"}
                </span>
                {email && <Badge variant="success">Verified</Badge>}
              </dd>
            </div>
            <div>
              <dt className="text-foreground-muted">Account role</dt>
              <dd className="font-medium capitalize">{account.role}</dd>
            </div>
            {date && (
              <div>
                <dt className="text-foreground-muted">Account created</dt>
                <dd>
                  <time dateTime={date.toISOString()}>
                    {new Intl.DateTimeFormat(undefined, {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    }).format(date)}
                  </time>
                </dd>
              </div>
            )}
          </dl>
        </div>
        <ClerkFailed>
          <Alert variant="error">
            Account details are temporarily unavailable. Reload to try again.
          </Alert>
        </ClerkFailed>
        <Link href={accountManagementPath} className={accountAction}>
          Manage account information
        </Link>
      </SettingsCard>
      {account.role === "candidate" && (
        <SettingsCard title="Professional profile">
          <p className="text-sm text-foreground-muted">
            Manage your experience, skills, projects and public profile.
          </p>
          <Link
            className={accountAction}
            href={
              account.candidateProfile
                ? "/candidate/profile"
                : "/candidate/onboarding"
            }
          >
            {account.candidateProfile
              ? "Open professional profile"
              : "Set up developer profile"}
          </Link>
        </SettingsCard>
      )}
      {account.role === "recruiter" && account.recruiterProfile && (
        <SettingsCard title="Recruiter profile">
          <p className="text-sm text-foreground-muted [overflow-wrap:anywhere]">
            {[
              account.recruiterProfile.title,
              account.recruiterProfile.companyName,
            ]
              .filter(Boolean)
              .join(" · ") ||
              "Your approved recruiter workspace is linked to this account."}
          </p>
          <Link href="/recruiter/dashboard" className={accountAction}>
            Open recruiter workspace
          </Link>
        </SettingsCard>
      )}
    </>
  );
}

export function ClerkSettings() {
  return (
    <div className="settings-clerk min-w-0">
      <ClerkFailed>
        <Alert variant="error">
          Clerk could not load account management. Reload to try again.
        </Alert>
      </ClerkFailed>
      <UserProfile
        routing="path"
        path={accountManagementPath}
        fallback={<RouteSkeleton label="Loading Clerk account controls…" />}
        appearance={{
          elements: {
            rootBox: "w-full",
            cardBox: "w-full max-w-full min-w-0",
            pageScrollBox: "min-w-0 [overflow-wrap:anywhere]",
            profileSection__danger: "hidden",
          },
        }}
      />
    </div>
  );
}
