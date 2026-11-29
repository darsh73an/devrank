"use client";

import { useEffect, useRef, useState } from "react";
import {
  LinkPlatformAccountSchema,
  PLATFORM_METADATA,
  PLATFORM_VERIFICATION_INSTRUCTIONS,
  PlatformSchema,
  type Platform,
  type PlatformAccount,
} from "@devrank/contracts";
import { Alert, Badge, Button } from "../../../../components/ui";
import {
  issueChallenge,
  linkAccount,
  unlinkAccount,
  updateManualStats,
  verifyAccount,
  verifyCrossLinks,
} from "./actions";
import { manualFields, manualInput } from "./forms";
import { type Operation, useOperation } from "../../../../lib/use-operation";

export const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const operation = useOperation();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="manual-stats-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg border border-slate-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = manualInput(new FormData(event.currentTarget));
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
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Enter the totals shown on your profile. DevRank records this data as
          self-reported.
        </p>
        {operation.message?.error && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(manualFields) as (keyof typeof manualFields)[]).map(
            (field) => (
              <label key={field} className="grid gap-1 text-sm">
                {manualFields[field]}
                {field !== "problemsSolved" && " (optional)"}
                <input
                  className={inputClass}
                  name={field}
                  type="number"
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
            ),
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => dialog.current?.close()}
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
}: {
  accounts: PlatformAccount[];
  verification: boolean;
  operation: Operation;
  onAccount: (account: PlatformAccount) => void;
  onUnlink: (platform: Platform) => void;
  onManual: (account: PlatformAccount) => void;
}) {
  const [selected, setSelected] = useState<Platform>("github");
  const [handle, setHandle] = useState("");
  const [unavailable, setUnavailable] = useState<Platform[]>([]);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!verification) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [verification]);

  return (
    <div className="space-y-4">
      {verification ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          When you request a check, DevRank reads your public profile for a
          token or checks links from your verified GitHub profile or profile
          README. You can continue with unverified accounts.
        </p>
      ) : (
        <form
          className="grid items-end gap-3 sm:grid-cols-[1fr_2fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = LinkPlatformAccountSchema.safeParse({
              platform: selected,
              handle,
            });
            if (!parsed.success) {
              operation.setMessage({
                error: true,
                text: "Enter a valid platform handle or public profile URL.",
              });
              return;
            }
            void operation.execute(
              () => linkAccount(parsed.data),
              (account) => {
                onAccount(account);
                setHandle("");
                return `${platformLabel(account.platform)} account saved.`;
              },
            );
          }}
        >
          <label className="grid min-w-0 gap-1 text-sm">
            Platform
            <select
              className={inputClass}
              value={selected}
              onChange={(event) =>
                setSelected(PlatformSchema.parse(event.target.value))
              }
            >
              {PlatformSchema.options.map((platform) => (
                <option key={platform} value={platform}>
                  {platformLabel(platform)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            Handle or public profile URL
            <input
              className={inputClass}
              required
              value={handle}
              maxLength={512}
              onChange={(event) => setHandle(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={operation.busy}>
            {accounts.some((account) => account.platform === selected)
              ? "Update link"
              : "Link account"}
          </Button>
        </form>
      )}
      {!accounts.length && (
        <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">
          No accounts linked. You can add them now or continue and return later.
        </p>
      )}
      {accounts.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
          {accounts.map((account) => {
            const {
              platform,
              isVerified,
              verificationExpiresAt,
              verificationToken,
            } = account;
            const currentToken =
              verificationToken &&
              verificationExpiresAt &&
              Date.parse(verificationExpiresAt) > now
                ? verificationToken
                : null;
            const instructions =
              PLATFORM_VERIFICATION_INSTRUCTIONS[
                platform as keyof typeof PLATFORM_VERIFICATION_INSTRUCTIONS
              ];
            return (
              <li key={account.id} className="space-y-3 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {platformLabel(platform)}
                    </p>
                    <a
                      href={PLATFORM_METADATA[platform].buildProfileUrl(
                        account.handle,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="break-all text-sm text-blue-700 hover:underline dark:text-blue-300"
                    >
                      {account.handle}
                    </a>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={isVerified ? "success" : "default"}>
                      {isVerified
                        ? "Verified"
                        : currentToken
                          ? "Challenge pending"
                          : "Unverified"}
                    </Badge>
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
                {verification &&
                  !isVerified &&
                  (instructions ? (
                    <div className="space-y-2">
                      {currentToken && (
                        <div className="space-y-1 text-sm">
                          <p>{instructions}</p>
                          <code className="block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">
                            {currentToken}
                          </code>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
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
                          if (result)
                            setUnavailable((previous) =>
                              "status" in result && result.status === 502
                                ? [
                                    ...previous.filter(
                                      (item) => item !== platform,
                                    ),
                                    platform,
                                  ]
                                : previous.filter((item) => item !== platform),
                            );
                        }}
                      >
                        {currentToken
                          ? "Check public profile"
                          : verificationToken
                            ? "Renew challenge"
                            : "Get verification token"}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      This platform uses verification through a link on your
                      verified GitHub profile or profile README.
                    </p>
                  ))}
                {(!verification || unavailable.includes(platform)) && (
                  <div className="flex flex-wrap gap-2">
                    {platform !== "github" && (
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
                    {!verification && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={operation.busy}
                        onClick={() =>
                          void operation.execute(
                            () => unlinkAccount(platform),
                            () => {
                              onUnlink(platform);
                              return `${platformLabel(platform)} account unlinked.`;
                            },
                          )
                        }
                      >
                        Unlink {platformLabel(platform)}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {verification &&
        accounts.some(
          ({ platform, isVerified }) => platform === "github" && isVerified,
        ) &&
        accounts.some(
          ({ platform, isVerified }) => platform !== "github" && !isVerified,
        ) && (
          <Button
            type="button"
            variant="secondary"
            disabled={operation.busy}
            onClick={() =>
              void operation.execute(verifyCrossLinks, (verified) => {
                verified.forEach(onAccount);
                setUnavailable((previous) =>
                  previous.filter(
                    (platform) =>
                      !verified.some(
                        (account) => account.platform === platform,
                      ),
                  ),
                );
                return verified.length
                  ? `Verified ${verified.map(({ platform }) => platformLabel(platform)).join(", ")}.`
                  : "No matching profile links were found.";
              })
            }
          >
            Check GitHub profile links
          </Button>
        )}
    </div>
  );
}
