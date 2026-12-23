"use client";
import { notify } from "../../../../components/ui/Toast";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { Tooltip } from "../../../../components/ui/Tooltip";
import { useFormChanges, useUnsavedChanges } from "../../../../lib/unsaved";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";

import { useEffect, useRef, useState } from "react";
import {
  invalidPlatformHandleMessage,
  LinkPlatformAccountSchema,
  PLATFORM_METADATA,
  PLATFORM_VERIFICATION_INSTRUCTIONS,
  PlatformSchema,
  platformCapabilities,
  platformOwnershipLabels,
  platformOwnershipStatus,
  type PlatformCapabilities,
  type Platform,
  type PlatformAccount,
} from "@devrank/contracts";
import { Alert, Badge, Button, EmptyState } from "../../../../components/ui";
import {
  issueChallenge,
  linkAccount,
  unlinkAccount,
  updateManualStats,
  verifyAccount,
  checkCrossLinks,
} from "./actions";
import { Icon } from "../../../../components/ui/Icon";
import { hackerRankFields, manualFields, manualInput } from "./forms";
import { type Operation, useOperation } from "../../../../lib/use-operation";

export const inputClass = "form-control";
const platformLabel = (platform: Platform) =>
  PLATFORM_METADATA[platform].displayName;

export function ManualStatsDialog({
  account,
  onSave,
  onClose,
}: {
  account: PlatformAccount;
  onSave: (account: PlatformAccount) => void;
  onClose: () => void;
}) {
  const changes = useFormChanges();
  const dialog = useRef<HTMLDialogElement>(null);
  const operation = useOperation();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const allowClose = () =>
    !operation.busy &&
    (!changes.isDirty() || window.confirm("Discard unsaved stats?"));
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        if (!allowClose()) event.preventDefault();
      }}
      onClose={onClose}
      aria-labelledby="manual-stats-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-line bg-surface p-5 text-foreground shadow-lg backdrop:bg-scrim/60"
    >
      <form
        inert={operation.busy}
        ref={changes.ref}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = manualInput(
            new FormData(event.currentTarget),
            account.platform,
          );
          if (!parsed.success) {
            const field = parsed.error.issues[0]
              ?.path[0] as keyof typeof manualFields;
            operation.setMessage({
              error: true,
              text: `${manualFields[field] ?? "Stats"}: ${parsed.error.issues[0]?.message}`,
            });
            return;
          }
          void operation.execute(
            () => updateManualStats(account.platform, parsed.data),
            (updated) => {
              onSave(updated);
              dialog.current?.close();
            },
          );
        }}
      >
        <h3 id="manual-stats-title" className="text-lg font-semibold">
          {platformLabel(account.platform)} manual stats
        </h3>
        <p className="text-sm text-foreground-muted">
          Enter the totals shown on your profile. DevRank records this data as
          self-reported.{" "}
          {account.platform === "hackerrank" &&
            "DevRank does not verify these certifications or show these claims to recruiters."}
        </p>
        {operation.message?.error && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(manualFields) as (keyof typeof manualFields)[])
            .filter(
              (field) =>
                account.platform === "hackerrank" ||
                !Object.hasOwn(hackerRankFields, field),
            )
            .map((field) => (
              <label key={field} className="grid gap-1 text-sm">
                {manualFields[field]}
                {field !== "problemsSolved" && " (optional)"}
                <input
                  className={inputClass}
                  name={field}
                  type={
                    Object.hasOwn(hackerRankFields, field) ? "text" : "number"
                  }
                  step={
                    ["contestRating", "maxRating", "codingScore"].includes(
                      field,
                    )
                      ? "any"
                      : 1
                  }
                  min={0}
                  required={field === "problemsSolved"}
                  defaultValue={account.manualStats?.[field]}
                />
              </label>
            ))}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={operation.busy}
            onClick={() => {
              if (allowClose()) dialog.current?.close();
            }}
          >
            Cancel
          </Button>
          <Button type="submit" loading={operation.busy}>
            Save manual stats
          </Button>
        </div>
      </form>
    </dialog>
  );
}

export function PlatformSteps({
  accounts,
  verification,
  operation,
  onAccount,
  onUnlink,
  onManual,
  settings = false,
  capabilities = platformCapabilities(),
}: {
  accounts: PlatformAccount[];
  verification: boolean;
  operation: Operation;
  onAccount: (account: PlatformAccount) => void;
  onUnlink: (platform: Platform) => void;
  onManual: (account: PlatformAccount) => void;
  settings?: boolean;
  capabilities?: PlatformCapabilities;
}) {
  const [selected, setSelected] = useState<Platform>("github");
  const [handle, setHandle] = useState("");
  const [editing, setEditing] = useState<Platform>();
  const editor = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const initialHandle =
    accounts.find(({ platform }) => platform === editing)?.handle ?? "";
  const dirty = handle !== initialHandle;
  useUnsavedChanges(() => dirty);
  useEffect(() => {
    if (editing) editor.current?.focus();
  }, [editing]);
  const [unavailable, setUnavailable] = useState<Platform[]>([]);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!verification && !settings) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [verification, settings]);

  function startEditing(platform: Platform, currentHandle = "") {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    setSelected(platform);
    setEditing(platform);
    setHandle(currentHandle);
    operation.setMessage(undefined);
  }

  function closeEditor() {
    setEditing(undefined);
    setHandle("");
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLButtonElement>(`[data-edit-platform="${editing}"]`)
        ?.focus(),
    );
  }

  function capabilitySummary(platform: Platform) {
    const { ownership, automaticMetrics, manualFallback } =
      capabilities[platform];
    const proof =
      ownership === "oauth"
        ? "GitLab OAuth"
        : ownership === "provider_or_challenge"
          ? "Provider identity or ownership challenge"
          : ownership === "challenge"
            ? "Ownership challenge"
            : "Ownership verification unavailable";
    const metrics =
      automaticMetrics === "authorized_transport"
        ? "Authorized automatic metrics"
        : automaticMetrics === "public_api"
          ? "Automatic public metrics"
          : "Automatic metrics unavailable";
    return `${proof} · ${metrics}${manualFallback ? " · Manual stats available" : ""}`;
  }

  const current = accounts.find((account) => account.platform === selected);
  const linkForm = (
    <form
      inert={operation.busy}
      className={
        settings
          ? "flex flex-wrap items-end gap-2"
          : "grid items-end gap-3 sm:grid-cols-[1fr_2fr_auto]"
      }
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = LinkPlatformAccountSchema.safeParse({
          platform: selected,
          handle,
        });
        if (!parsed.success) {
          operation.setMessage({
            error: true,
            text: invalidPlatformHandleMessage(selected),
          });
          return;
        }
        void operation.execute(
          () => linkAccount(parsed.data),
          (account) => {
            onAccount(account);
            if (settings) closeEditor();
            else setHandle("");
            const existing = accounts.find(
              ({ platform }) => platform === account.platform,
            );
            if (
              existing?.handle.toLowerCase() === account.handle.toLowerCase()
            ) {
              return `This ${platformLabel(account.platform)} account is already linked.`;
            }
            return existing
              ? `${platformLabel(account.platform)} link updated.`
              : `${platformLabel(account.platform)} account linked.`;
          },
        );
      }}
    >
      {!settings && (
        <label className="grid min-w-0 gap-1 text-sm">
          Platform
          <select
            className={inputClass}
            name="platform"
            value={selected}
            onChange={(event) => {
              if (dirty && !window.confirm("Discard your unsaved changes?"))
                return;
              setSelected(PlatformSchema.parse(event.target.value));
              setHandle("");
              operation.setMessage(undefined);
            }}
          >
            {PlatformSchema.options.map((platform) => (
              <option key={platform} value={platform}>
                {platformLabel(platform)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="grid min-w-0 flex-1 basis-52 gap-1 text-sm">
        {selected === "gitlab" && (
          <span className="text-xs text-foreground-muted">
            Use your GitLab.com username. Connect GitLab in Sign-in &amp;
            devices for OAuth verification.
          </span>
        )}
        {selected === "hackerrank" && (
          <span className="text-xs text-foreground-muted">
            Public profile link only. Manual claims stay private and unverified.
          </span>
        )}
        {current && (
          <span className="text-xs text-foreground-muted [overflow-wrap:anywhere]">
            Linked as {current.handle}. Replacing this account clears its
            verification and manual stats.
          </span>
        )}
        {current
          ? "Replacement handle or public profile URL"
          : "Handle or public profile URL"}
        <input
          className={inputClass}
          ref={editor}
          name="handle"
          value={handle}
          maxLength={512}
          onChange={(event) => setHandle(event.target.value)}
        />
      </label>
      <Button
        type="submit"
        loading={operation.busy && settings}
        disabled={
          operation.busy || !handle.trim() || handle.trim() === current?.handle
        }
      >
        {current ? "Update link" : "Link account"}
      </Button>
      {settings && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            if (!dirty || window.confirm("Discard your unsaved changes?"))
              closeEditor();
          }}
        >
          Cancel
        </Button>
      )}
      {settings && operation.message?.error && (
        <Alert variant="error" className="w-full">
          {operation.message.text}
        </Alert>
      )}
      <p className="basis-full text-xs text-foreground-muted sm:col-span-full">
        {capabilitySummary(selected)}
      </p>
    </form>
  );
  const platforms = settings
    ? PlatformSchema.options
    : accounts.map(({ platform }) => platform);

  return (
    <div className="space-y-4">
      {settings && !editing && operation.message?.error && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
      {verification ? (
        <p className="text-sm text-foreground-muted">
          For accounts that support a verification token, copy the token to the
          specified public profile field and run the check. Links on your GitHub
          profile or profile README can record cross-references. You can
          continue with unverified accounts for a private evaluation.
        </p>
      ) : (
        !settings && linkForm
      )}
      {!settings && !accounts.length && (
        <div className="space-y-2">
          <StatusBadge status="disconnected" label="Disconnected" />
          <EmptyState
            title="No accounts linked"
            description="You can add them now or continue and return later."
          />
        </div>
      )}
      {accounts.some(
        ({ platform }) => capabilities[platform].manualFallback,
      ) && (
        <p className="text-sm text-foreground-muted">
          You can enter manual stats for linked coding platforms even if
          verification or automatic collection is unavailable. DevRank records
          manual stats as self-reported. They stay in your private assessment
          and cannot raise your recruiter score.
        </p>
      )}
      {platforms.length > 0 && (
        <ul
          ref={list}
          className="divide-y divide-line rounded-md border border-line"
        >
          {platforms.map((platform) => {
            const account = accounts.find((item) => item.platform === platform);
            const label = platformLabel(platform);
            const icon =
              platform === "github" || platform === "gitlab" ? "git" : "code";
            if (!account)
              return (
                <li key={platform} className="space-y-3 px-3 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="flex items-center gap-2 whitespace-nowrap text-sm font-semibold">
                        <Icon name={icon} className="text-accent" />
                        {label}
                      </p>
                      <StatusBadge status="disconnected" label="Disconnected" />
                      <p className="basis-full text-xs text-foreground-muted">
                        {capabilitySummary(platform)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={operation.busy || editing === platform}
                      aria-label={`Connect ${label}`}
                      data-edit-platform={platform}
                      onClick={() => startEditing(platform)}
                    >
                      Connect
                    </Button>
                  </div>
                  {editing === platform && linkForm}
                </li>
              );
            const { verificationExpiresAt, verificationToken } = account;
            const ownership = platformOwnershipStatus(account);
            const isVerified = ownership === "verified";
            const currentToken =
              verificationToken &&
              verificationExpiresAt &&
              Date.parse(verificationExpiresAt) > now
                ? verificationToken
                : null;
            const expired = Boolean(
              verificationToken && verificationExpiresAt && !currentToken,
            );
            const instructions =
              PLATFORM_VERIFICATION_INSTRUCTIONS[
                platform as keyof typeof PLATFORM_VERIFICATION_INSTRUCTIONS
              ];
            return (
              <li key={platform} className="space-y-3 bg-surface px-3 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <Icon name={icon} className="text-accent" />
                      {platformLabel(platform)}
                    </p>
                    <a
                      href={PLATFORM_METADATA[platform].buildProfileUrl(
                        account.handle,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="break-all text-sm text-accent hover:underline"
                    >
                      {account.handle}
                      {settings && (
                        <>
                          <Icon
                            name="external"
                            className="ml-1 inline-block align-text-bottom"
                          />
                          <span className="sr-only">
                            {" "}
                            (external profile, opens in a new tab)
                          </span>
                        </>
                      )}
                    </a>
                    {settings && account.lastSyncedAt && (
                      <p className="text-xs text-foreground-muted">
                        Last successful sync{" "}
                        <time dateTime={account.lastSyncedAt}>
                          {new Date(account.lastSyncedAt)
                            .toISOString()
                            .slice(0, 16)
                            .replace("T", " ")}{" "}
                          UTC
                        </time>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge status="connected" label="Connected" />
                    <Tooltip
                      text={
                        isVerified
                          ? "DevRank checked direct control of this account."
                          : ownership === "cross_referenced"
                            ? "GitHub lists this profile. Direct ownership remains unverified."
                            : capabilities[platform].ownership === "unavailable"
                              ? "This platform has no supported ownership check."
                              : "Use a supported ownership challenge for this account."
                      }
                    >
                      <span>
                        <StatusBadge
                          status={
                            isVerified
                              ? "verified"
                              : currentToken
                                ? "pending"
                                : "unverified"
                          }
                          label={
                            currentToken && !isVerified
                              ? "Challenge pending"
                              : expired && !isVerified
                                ? "Challenge expired"
                                : platformOwnershipLabels[ownership]
                          }
                        />
                      </span>
                    </Tooltip>
                    {unavailable.includes(platform) && (
                      <Badge variant="warning">
                        Verification data unavailable
                      </Badge>
                    )}
                    {account.manualStats && (
                      <Badge>Self-reported stats saved</Badge>
                    )}
                  </div>
                </div>
                {(verification || settings) &&
                  !isVerified &&
                  (platform === "gitlab" ? (
                    <div className="space-y-2 text-sm">
                      <p>
                        Connect GitLab under{" "}
                        <a
                          href="/settings/security"
                          className="text-accent underline"
                        >
                          Sign-in &amp; devices
                        </a>
                        , then check the linked username.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={operation.busy}
                        onClick={() =>
                          void operation.execute(
                            () =>
                              linkAccount({ platform, handle: account.handle }),
                            (updated) => {
                              onAccount(updated);
                              if (
                                platformOwnershipStatus(updated) === "verified"
                              )
                                return "GitLab ownership verified.";
                              notify(
                                "warning",
                                "No matching verified GitLab identity found. Connect GitLab in Sign-in & devices and check that the usernames match.",
                              );
                            },
                          )
                        }
                      >
                        Check GitLab OAuth
                      </Button>
                    </div>
                  ) : instructions ? (
                    <div className="space-y-2">
                      {expired && (
                        <p className="text-sm text-foreground-muted">
                          Your verification token expired. Renew the challenge,
                          replace the old token on your public profile, and
                          check again.
                        </p>
                      )}
                      {!currentToken && !expired && (
                        <p className="text-sm text-foreground-muted">
                          {instructions}
                        </p>
                      )}
                      {currentToken && (
                        <div className="space-y-1 text-sm">
                          <p>{instructions}</p>
                          <code className="block break-all rounded bg-surface-muted p-2">
                            {currentToken}
                          </code>
                          <p className="text-xs text-foreground-muted">
                            Expires at{" "}
                            {new Date(verificationExpiresAt!)
                              .toISOString()
                              .slice(11, 16)}{" "}
                            UTC.
                          </p>
                        </div>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={operation.busy}
                        onClick={async () => {
                          if (!currentToken) {
                            await operation.execute(
                              () => issueChallenge(platform),
                              (challenge) => {
                                setNow(Date.now());
                                onAccount({
                                  ...account,
                                  verificationToken:
                                    challenge.verificationToken,
                                  verificationExpiresAt: challenge.expiresAt,
                                });
                                return "Verification challenge issued.";
                              },
                            );
                            return;
                          }
                          const result = await operation.execute(
                            () => verifyAccount(platform, currentToken),
                            (updated) => {
                              onAccount(updated);
                              return `${platformLabel(platform)} ownership verified.`;
                            },
                          );
                          if (!result) return;
                          const failed = "error" in result;
                          setUnavailable((previous) => {
                            const remaining = previous.filter(
                              (item) => item !== platform,
                            );
                            return failed &&
                              (result.platformReason ===
                                "upstream_unavailable" ||
                                result.platformReason === "profile_unavailable")
                              ? [...remaining, platform]
                              : remaining;
                          });
                          if (
                            failed &&
                            (result.platformReason === "challenge_expired" ||
                              result.platformReason === "challenge_mismatch" ||
                              result.platformReason === "challenge_required")
                          ) {
                            onAccount({ ...account, verificationToken: null });
                          }
                        }}
                      >
                        {currentToken
                          ? "Check public profile"
                          : verificationExpiresAt
                            ? "Renew challenge"
                            : "Get verification token"}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-foreground-muted">
                      Ownership verification is unavailable. A GitHub profile
                      link can record a cross-reference.
                    </p>
                  ))}
                {(!verification || platform !== "github") && (
                  <div className="flex flex-wrap gap-2">
                    {capabilities[platform].manualFallback && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={operation.busy}
                        onClick={() => onManual(account)}
                      >
                        {account.manualStats
                          ? "Edit manual stats"
                          : "Enter manual stats"}
                      </Button>
                    )}
                    {settings && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={operation.busy || editing === platform}
                        aria-label={`Reconnect ${label}`}
                        data-edit-platform={platform}
                        onClick={() => startEditing(platform, account.handle)}
                      >
                        Reconnect
                      </Button>
                    )}
                    {!verification && (
                      <ConfirmAction
                        title={`Unlink ${label}?`}
                        aria-label={
                          settings ? `Disconnect ${label}` : undefined
                        }
                        consequence="This account and its verification will be removed from your linked platforms. Link it again to use it for future evaluations."
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={operation.busy}
                        run={() =>
                          operation.execute(
                            () => unlinkAccount(platform),
                            () => {
                              if (editing === platform) closeEditor();
                              onUnlink(platform);
                              return `${platformLabel(platform)} account unlinked.`;
                            },
                          )
                        }
                      >
                        {settings ? "Disconnect" : `Unlink ${label}`}
                      </ConfirmAction>
                    )}
                  </div>
                )}
                {editing === platform && linkForm}
              </li>
            );
          })}
        </ul>
      )}
      {(verification || settings) &&
        accounts.some(
          (account) =>
            account.platform === "github" &&
            platformOwnershipStatus(account) === "verified",
        ) &&
        accounts.some(
          (account) =>
            account.platform !== "github" &&
            platformOwnershipStatus(account) !== "verified",
        ) && (
          <Button
            type="button"
            variant="secondary"
            disabled={operation.busy}
            onClick={() =>
              void operation.execute(checkCrossLinks, (references) => {
                references.forEach(onAccount);
                setUnavailable((previous) =>
                  previous.filter(
                    (platform) =>
                      !references.some(
                        (account) => account.platform === platform,
                      ),
                  ),
                );
                return references.length
                  ? `Found profile links for ${references.map(({ platform }) => platformLabel(platform)).join(", ")}. Ownership requires proof on the destination platform.`
                  : "No matching profile links were found. Add the public profile URLs for your linked accounts to your GitHub profile or profile README, then check again.";
              })
            }
          >
            Check GitHub profile links
          </Button>
        )}
    </div>
  );
}
