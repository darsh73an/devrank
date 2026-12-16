"use client";

import { useEffect, useRef, useState } from "react";
import { PublicProfileContent } from "../../../../components/profile/PublicProfileContent";
import { ProfileSection } from "../../../../components/profile/ProfileContent";
import { Alert, Button } from "../../../../components/ui";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";
import { Icon } from "../../../../components/ui/Icon";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { notify } from "../../../../components/ui/Toast";
import {
  publicProfilePath,
  type OwnerProfile,
  type PublicProfile,
} from "../../../../lib/professional-profile";
import { useOperation } from "../../../../lib/use-operation";
import {
  loadProfessionalPreview,
  publishProfessionalProfile,
  revokeProfessionalProfile,
} from "./actions";

export function ProfilePreview() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<PublicProfile>();
  const operation = useOperation();

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  useEffect(() => {
    if (!open && !operation.busy && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [open, operation.busy]);

  function load() {
    void operation.execute(loadProfessionalPreview, setProfile);
  }

  return (
    <>
      <Button
        ref={trigger}
        variant="secondary"
        aria-haspopup="dialog"
        loading={operation.busy && !open}
        onClick={() => {
          setProfile(undefined);
          setOpen(true);
          load();
        }}
      >
        Public preview
      </Button>
      {open && (
        <dialog
          ref={dialog}
          aria-labelledby="professional-preview-title"
          onClose={() => {
            restoreFocus.current = true;
            setOpen(false);
          }}
          className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-auto rounded-xl border border-line bg-surface p-3 text-foreground [overflow-wrap:anywhere] shadow-lg backdrop:bg-scrim/60 sm:p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2
              id="professional-preview-title"
              className="text-lg font-semibold"
            >
              Public profile preview
            </h2>
            <Button
              type="button"
              autoFocus
              variant="secondary"
              onClick={() => dialog.current?.close()}
            >
              Close preview
            </Button>
          </div>
          {operation.busy && (
            <p role="status" className="text-sm text-foreground-muted">
              Loading profile preview…
            </p>
          )}
          {operation.message?.error && (
            <div className="space-y-2">
              <Alert variant="error">{operation.message.text}</Alert>
              <Button variant="secondary" onClick={load}>
                Retry preview
              </Button>
            </div>
          )}
          {profile && !operation.busy && (
            <PublicProfileContent profile={profile} preview />
          )}
        </dialog>
      )}
    </>
  );
}

function publicUrl(id: string) {
  return new URL(publicProfilePath(id), window.location.origin).href;
}

async function copyPublicUrl(id: string) {
  try {
    await navigator.clipboard.writeText(publicUrl(id));
    notify("success", "Public profile link copied.");
  } catch {
    notify("error", "Copy the public profile link manually.");
    const field = document.querySelector<HTMLInputElement>(
      "#public-profile-url",
    );
    field?.focus();
    field?.select();
  }
}

export function ShareProfile({ publicId }: { publicId: string }) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function share() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({
          title: "DevRank professional profile",
          url: publicUrl(publicId),
        });
      } else {
        await copyPublicUrl(publicId);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        await copyPublicUrl(publicId);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Button variant="secondary" loading={busy} onClick={() => void share()}>
      Share profile
    </Button>
  );
}

export function Visibility({
  visibility,
}: {
  visibility: OwnerProfile["visibility"];
}) {
  const [consent, setConsent] = useState(false);
  const [origin, setOrigin] = useState("");
  const operation = useOperation();
  const published = visibility.visibility === "public";
  useEffect(() => setOrigin(window.location.origin), []);

  return (
    <ProfileSection
      id="visibility"
      title="Visibility & sharing"
      icon="lock"
      action={
        <span aria-live="polite">
          <StatusBadge
            status={published ? "open" : "closed"}
            label={published ? "Public" : "Private"}
          />
        </span>
      }
    >
      <div className="space-y-3 text-sm text-foreground-muted">
        <p>
          {published
            ? "Anyone with the link can view this profile."
            : "Your profile is private until you publish it."}
        </p>
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer font-medium text-foreground">
            What becomes public?
          </summary>
          <p className="mt-2">
            Anyone with the public link can see your display name, headline,
            location, availability, open-to-work status, bio, skills, education,
            work and internship records, featured projects and their links,
            portfolio, LinkedIn and verified GitHub profile. Changes to these
            fields appear on the shared page. Query strings and fragments are
            removed from shared links.
          </p>
          <p className="mt-2">
            Your Clerk photo, target role, account email, resume, and private
            evaluations stay private. Recruiter discovery and scorecard sharing
            have separate controls.
          </p>
        </details>
        {visibility.visibility === "public" ? (
          <div className="space-y-2">
            <label
              htmlFor="public-profile-url"
              className="block font-medium text-foreground"
            >
              Public profile link
            </label>
            <input
              id="public-profile-url"
              className="form-control"
              value={origin + publicProfilePath(visibility.publicId)}
              readOnly
            />
            <div className="flex flex-wrap gap-2">
              <ShareProfile publicId={visibility.publicId} />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void copyPublicUrl(visibility.publicId)}
              >
                Copy link
              </Button>
              <a
                href={publicProfilePath(visibility.publicId)}
                target="_blank"
                rel="noopener noreferrer"
                className="action action-secondary min-h-8 text-sm"
              >
                View public profile <Icon name="external" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <ConfirmAction
                title="Disable public visibility?"
                consequence="The current link will stop working. Publishing again will create a new link."
                confirmLabel="Disable visibility"
                variant="secondary"
                size="sm"
                run={() =>
                  operation.execute(revokeProfessionalProfile, () => {
                    setConsent(false);
                    requestAnimationFrame(() =>
                      document.getElementById("visibility")?.focus(),
                    );
                    return "Public profile link disabled.";
                  })
                }
              >
                Disable visibility
              </ConfirmAction>
            </div>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!consent) return;
              void operation.execute(
                () => publishProfessionalProfile({ consent }),
                () => {
                  setConsent(false);
                  requestAnimationFrame(() =>
                    document.getElementById("public-profile-url")?.focus(),
                  );
                  return "Public profile published.";
                },
              );
            }}
          >
            <label className="flex items-start gap-2 font-medium text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={consent}
                onChange={(event) => {
                  setConsent(event.target.checked);
                  operation.setMessage(undefined);
                }}
                disabled={operation.busy}
              />
              I agree to share my professional details with anyone who has my
              public profile link.
            </label>
            {operation.message?.error && (
              <Alert variant="error">{operation.message.text}</Alert>
            )}
            <Button type="submit" disabled={!consent} loading={operation.busy}>
              Publish profile
            </Button>
          </form>
        )}
      </div>
    </ProfileSection>
  );
}
