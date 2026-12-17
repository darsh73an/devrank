"use client";

import { useState } from "react";
import type {
  CandidateConsentState,
  PlatformAccount,
  PlatformCapabilities,
} from "@devrank/contracts";
import { Alert } from "../../../../components/ui";
import Link from "../../../../components/nav/GuardedLink";
import { useOperation } from "../../../../lib/use-operation";
import type { OwnerProfile } from "../../../../lib/professional-profile";
import { ShareControls } from "../../candidate/dashboard/ShareControls";
import type { ShareStatus } from "../../candidate/dashboard/data";
import { ConsentControls } from "../../candidate/onboarding/ConsentControls";
import {
  ManualStatsDialog,
  PlatformSteps,
} from "../../candidate/onboarding/PlatformSteps";
import { Visibility } from "../../candidate/profile/Visibility";
import { SettingsCard } from "./SettingsCard";

export function PrivacySettings({
  initial,
  visibility,
  scorecard,
}: {
  initial: CandidateConsentState;
  visibility: OwnerProfile["visibility"];
  scorecard: ShareStatus;
}) {
  const [consents, setConsents] = useState(initial);
  const operation = useOperation();
  return (
    <>
      <SettingsCard title="Data permissions">
        <p className="text-sm text-foreground-muted">
          Each permission controls a separate use of your evidence or contact
          details. Profile publication and public scorecard links have their own
          controls below. Where configured, DevRank sends selected, sanitized
          assessment signals to OpenAI for advisory feedback.
        </p>
        {operation.message?.error && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
        <ConsentControls
          consents={consents}
          onChange={setConsents}
          operation={operation}
          settings
        />
      </SettingsCard>
      <Visibility visibility={visibility} />
      <ShareControls
        initialStatus={scorecard}
        allowed={initial.permissions.scorecard_sharing}
        settings
      />
    </>
  );
}

export function ConnectedSettings({
  initial,
  capabilities,
}: {
  initial: PlatformAccount[];
  capabilities?: PlatformCapabilities;
}) {
  const [accounts, setAccounts] = useState(initial);
  const [manual, setManual] = useState<PlatformAccount>();
  const operation = useOperation();
  function update(account: PlatformAccount) {
    setAccounts((previous) => [
      ...previous.filter(({ platform }) => platform !== account.platform),
      account,
    ]);
  }
  return (
    <SettingsCard title="Developer platforms">
      <p className="text-sm text-foreground-muted">
        Use a supported challenge or provider identity to verify ownership.
        GitHub profile links record cross-references. Sign-in providers are
        managed under{" "}
        <Link href="/settings/security" className="text-accent underline">
          account information
        </Link>
        .
      </p>
      <PlatformSteps
        settings
        accounts={accounts}
        capabilities={capabilities}
        verification={false}
        operation={operation}
        onAccount={update}
        onUnlink={(platform) =>
          setAccounts((previous) =>
            previous.filter((account) => account.platform !== platform),
          )
        }
        onManual={setManual}
      />
      {manual && (
        <ManualStatsDialog
          account={manual}
          onSave={update}
          onClose={() => setManual(undefined)}
        />
      )}
    </SettingsCard>
  );
}
