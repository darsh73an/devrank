"use client";
import { allowNavigation } from "../../../../lib/unsaved";
import { useFormChanges } from "../../../../lib/unsaved";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";

import Link from "../../../../components/nav/GuardedLink";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  CONSENT_PURPOSE_METADATA,
  ConsentPurposeSchema,
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  EXPERIENCE_LEVEL_METADATA,
  ExperienceLevelSchema,
  type CandidateConsentState,
  type CandidateOnboardingStep,
  type CandidateProfile,
  type CollectionStatusResponse,
  type PlatformAccount,
  type ResumeStatusSchema,
  type UpdateCandidateProfile,
} from "@devrank/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
} from "../../../../components/ui";
import {
  removeResume,
  saveConsents,
  updateProfile,
  uploadResume,
} from "./actions";
import { Evaluation } from "./Evaluation";
import {
  nextSavedStep,
  profileInput,
  projectInput,
  resumeStep,
  roleInput,
  stepLabels,
  steps,
  validateResume,
} from "./forms";
import { useOperation } from "../../../../lib/use-operation";
import { inputClass, ManualStatsDialog, PlatformSteps } from "./PlatformSteps";

export function Wizard({
  profile: initialProfile,
  accounts: initialAccounts,
  consents: initialConsents,
  resume,
  evaluation: initialEvaluation,
  step,
}: {
  profile: CandidateProfile;
  accounts: PlatformAccount[];
  consents: CandidateConsentState;
  resume: ReturnType<typeof ResumeStatusSchema.parse>;
  evaluation: CollectionStatusResponse;
  step?: string;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [accounts, setAccounts] = useState(initialAccounts);
  const [consents, setConsents] = useState(initialConsents);
  const [hasResume, setHasResume] = useState(resume.hasResume);
  const [evaluation, setEvaluation] = useState(initialEvaluation);
  const [section, setSection] = useState(() =>
    resumeStep(profile.onboardingStep, !!profile.targetRole, step),
  );
  const [manualAccount, setManualAccount] = useState<PlatformAccount>();
  const changes = useFormChanges();
  const heading = useRef<HTMLHeadingElement>(null);
  const changed = useRef(false);
  const operation = useOperation();
  const index = steps.indexOf(section);
  const furthest = steps.indexOf(profile.onboardingStep);

  useEffect(() => {
    if (changed.current) heading.current?.focus();
  }, [section]);

  function navigate(destination: CandidateOnboardingStep) {
    changed.current = true;
    operation.setMessage(undefined);
    setSection(destination);
  }

  function saveAndContinue(input: UpdateCandidateProfile = {}) {
    const next = steps[index + 1];
    const onboardingStep = nextSavedStep(profile.onboardingStep, next);
    if (
      onboardingStep === profile.onboardingStep &&
      !Object.keys(input).length
    ) {
      navigate(next);
      return;
    }
    void operation.execute(
      () => updateProfile({ ...input, onboardingStep }),
      (updated) => {
        setProfile(updated);
        changes.markSaved();
        navigate(next);
        return "Evaluation setup saved.";
      },
    );
  }

  function updateAccount(updated: PlatformAccount) {
    setAccounts((previous) =>
      [
        ...previous.filter(({ platform }) => platform !== updated.platform),
        updated,
      ].sort((a, b) => a.platform.localeCompare(b.platform)),
    );
  }

  const continueButton = (
    <Button
      type="button"
      disabled={operation.busy}
      onClick={() => {
        if (allowNavigation()) saveAndContinue();
      }}
    >
      Continue
    </Button>
  );
  let content: ReactNode;

  switch (section) {
    case "role":
      content = (
        <form
          ref={changes.ref}
          inert={operation.busy}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = roleInput(new FormData(event.currentTarget));
            if (!parsed.success)
              return operation.setMessage({
                error: true,
                text: "Choose a target role.",
              });
            saveAndContinue({ targetRole: parsed.data });
          }}
        >
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-3 text-sm text-foreground-muted">
              Choose the role that best matches the work you want assessed.
            </legend>
            {DeveloperRoleSchema.options.map((role) => {
              const info = DEVELOPER_ROLE_METADATA[role];
              return (
                <label
                  key={role}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-control p-3 transition-colors hover:bg-surface-muted has-checked:border-accent has-checked:bg-accent-subtle"
                >
                  <input
                    className="mt-1 accent-accent"
                    type="radio"
                    name="targetRole"
                    value={role}
                    defaultChecked={role === profile.targetRole}
                    required
                  />
                  <span className="space-y-1">
                    <span className="block text-sm font-semibold">
                      {info.shortLabel}
                    </span>
                    <span className="block text-sm text-foreground-muted">
                      {info.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          <Button type="submit" loading={operation.busy}>
            Save and continue
          </Button>
        </form>
      );
      break;
    case "profile":
      content = (
        <form
          ref={changes.ref}
          inert={operation.busy}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = profileInput(new FormData(event.currentTarget));
            if (!parsed.success)
              return operation.setMessage({
                error: true,
                text: "Check your profile fields. Use an HTTP or HTTPS portfolio URL and stay within the character limits.",
              });
            saveAndContinue(parsed.data);
          }}
        >
          <p className="text-sm text-foreground-muted">
            These optional details describe your experience and work.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Experience
              <select
                className={inputClass}
                name="experienceLevel"
                defaultValue={profile.experienceLevel ?? ""}
              >
                <option value="">Select experience</option>
                {ExperienceLevelSchema.options.map((level) => (
                  <option key={level} value={level}>
                    {EXPERIENCE_LEVEL_METADATA[level].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Location
              <input
                className={inputClass}
                name="location"
                maxLength={120}
                defaultValue={profile.location ?? ""}
              />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Portfolio URL
            <input
              className={inputClass}
              name="portfolioUrl"
              type="url"
              maxLength={2048}
              defaultValue={profile.portfolioUrl ?? ""}
              placeholder="https://example.com"
            />
          </label>
          <label className="grid gap-1 text-sm">
            Bio
            <textarea
              className={inputClass}
              name="bio"
              rows={4}
              maxLength={1000}
              defaultValue={profile.bio ?? ""}
            />
          </label>
          <Button type="submit" loading={operation.busy}>
            Save and continue
          </Button>
        </form>
      );
      break;
    case "platforms":
    case "verification":
      content = (
        <>
          <PlatformSteps
            accounts={accounts}
            verification={section === "verification"}
            operation={operation}
            onAccount={updateAccount}
            onUnlink={(platform) =>
              setAccounts((previous) =>
                previous.filter((account) => account.platform !== platform),
              )
            }
            onManual={setManualAccount}
          />
          {continueButton}
        </>
      );
      break;
    case "resume":
      content = (
        <>
          <p className="text-sm text-foreground-muted">
            Your PDF is private by default. It provides context for eligible
            recruiters if you grant access. Skipping it has no effect on your
            score.
          </p>
          {hasResume ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">PDF stored</Badge>
              <a
                href="/candidate/onboarding/resume"
                className="rounded px-2 py-1 text-sm font-medium text-accent hover:underline"
              >
                Download PDF
              </a>
              <ConfirmAction
                title="Delete resume?"
                consequence="Your stored PDF will be removed. Upload a new copy to make it available again."
                type="button"
                size="sm"
                variant="danger"
                disabled={operation.busy}
                run={() =>
                  operation.execute(removeResume, () => {
                    setHasResume(false);
                    return "Resume deleted.";
                  })
                }
              >
                Delete PDF
              </ConfirmAction>
            </div>
          ) : (
            <p className="text-sm text-foreground-muted">No resume uploaded.</p>
          )}
          <form
            ref={changes.ref}
            inert={operation.busy}
            className="space-y-3"
            onSubmit={async (event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              const error = validateResume(data.get("resume"), resume.maxBytes);
              if (error)
                return operation.setMessage({ error: true, text: error });
              await operation.execute(
                () => uploadResume(data),
                () => {
                  form.reset();
                  setHasResume(true);
                  return "Resume saved.";
                },
              );
            }}
          >
            <label className="grid gap-1 text-sm">
              Select PDF (
              {new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(
                resume.maxBytes / 1024 ** 2,
              )}{" "}
              MB limit)
              <input
                name="resume"
                className={inputClass}
                type="file"
                accept=".pdf,application/pdf"
                required
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="secondary"
                loading={operation.busy}
              >
                {hasResume ? "Replace PDF" : "Upload PDF"}
              </Button>
              <Button
                type="button"
                disabled={operation.busy}
                onClick={() => {
                  if (allowNavigation()) saveAndContinue();
                }}
              >
                {hasResume ? "Continue" : "Skip resume"}
              </Button>
            </div>
          </form>
        </>
      );
      break;
    case "projects":
      content = (
        <form
          ref={changes.ref}
          inert={operation.busy}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = projectInput(new FormData(event.currentTarget));
            if (!parsed.success)
              return operation.setMessage({
                error: true,
                text: "Enter up to five valid HTTP or HTTPS links, one per line.",
              });
            saveAndContinue(parsed.data);
          }}
        >
          <p className="text-sm text-foreground-muted">
            Add up to five public links. With data collection permission,
            DevRank can check whether these deployments are reachable.
          </p>
          <label className="grid gap-1 text-sm">
            Live project URLs, one per line
            <textarea
              className={inputClass}
              name="deploymentUrls"
              rows={4}
              maxLength={10245}
              defaultValue={profile.deploymentUrls.join("\n")}
              placeholder="https://project.example.com"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={operation.busy}>
              Save and continue
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={operation.busy}
              onClick={() => {
                if (allowNavigation()) saveAndContinue();
              }}
            >
              {profile.deploymentUrls.length
                ? "Keep saved links"
                : "Skip projects"}
            </Button>
          </div>
        </form>
      );
      break;
    case "consent":
      content = (
        <>
          <p className="text-sm text-foreground-muted">
            You can grant or revoke each permission independently. Evaluation
            uses public coding activity, selected GitHub repository signals,
            deployment reachability, and any self-reported stats you add. These
            inputs support role scoring and feedback. When configured, OpenAI
            receives selected, sanitized assessment signals to help generate
            feedback.
          </p>
          <ul className="divide-y divide-line rounded-md border border-line">
            {ConsentPurposeSchema.options.map((purpose) => {
              const info = CONSENT_PURPOSE_METADATA[purpose];
              const granted = consents.permissions[purpose];
              const consequences = {
                data_collection:
                  "New evaluations require this permission. Grant it again to resume assessment.",
                recruiter_discovery:
                  "Your profile will leave recruiter discovery and eligible recruiters will lose resume access.",
                recruiter_outreach:
                  "Recruiters will lose permission to move you to interview or offer in named review.",
                contact_sharing:
                  "Recruiters will lose access to your direct contact email.",
                scorecard_sharing:
                  "Any active public scorecard link will stop working.",
                resume_sharing:
                  "Eligible recruiters will lose download access to your stored resume.",
              };
              return (
                <li
                  key={purpose}
                  className="grid grid-cols-1 items-center gap-x-4 gap-y-2.5 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-sm font-semibold">{info.label}</p>
                      <Badge variant={granted ? "success" : "default"}>
                        {granted ? "Granted" : "Off"}
                      </Badge>
                    </div>
                    <p className="text-sm text-foreground-muted">
                      {info.description}{" "}
                      {info.requiredForEvaluation &&
                        "Required to submit an evaluation."}
                    </p>
                  </div>
                  <ConfirmAction
                    title={`Revoke ${info.label}?`}
                    consequence={granted ? consequences[purpose] : undefined}
                    type="button"
                    size="sm"
                    className="w-22 justify-self-start"
                    variant="secondary"
                    disabled={operation.busy}
                    aria-label={`${granted ? "Revoke" : "Grant"} ${info.label}`}
                    run={() =>
                      operation.execute(
                        () =>
                          saveConsents({
                            consents: [{ purpose, granted: !granted }],
                          }),
                        (updated) => {
                          setConsents(updated);
                          return `${info.label} ${updated.permissions[purpose] ? "granted" : "revoked"}.`;
                        },
                      )
                    }
                  >
                    {granted ? "Revoke" : "Grant"}
                  </ConfirmAction>
                </li>
              );
            })}
          </ul>
          {continueButton}
        </>
      );
      break;
    case "evaluation":
      content = (
        <>
          <Evaluation
            evaluation={evaluation}
            onEvaluation={setEvaluation}
            consent={consents.permissions.data_collection}
            operation={operation}
            accounts={accounts}
            onManual={setManualAccount}
            onConsent={() => navigate("consent")}
          />
          <Link
            href="/candidate/dashboard"
            className="action action-secondary mt-4"
          >
            Open candidate workspace
          </Link>
        </>
      );
      break;
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header className="page-heading">
        <h1>Evaluation setup</h1>
        <p className="mt-1 text-sm text-foreground-muted">
          Set up a developer assessment. Your saved changes are available when
          you return.
        </p>
      </header>
      <div className="grid items-start gap-4 xl:grid-cols-[12.5rem_minmax(0,1fr)]">
        <Card as="nav" className="p-2">
          <p className="step-count">
            Step {steps.indexOf(section) + 1} of {steps.length}
          </p>
          <ol
            aria-label="Evaluation setup steps"
            className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-1"
          >
            {steps.map((item, position) => (
              <li key={item}>
                <button
                  type="button"
                  aria-label={stepLabels[item]}
                  aria-current={item === section ? "step" : undefined}
                  disabled={
                    operation.busy ||
                    position > furthest ||
                    (!profile.targetRole && position > 0)
                  }
                  onClick={() => {
                    if (item !== section && allowNavigation()) navigate(item);
                  }}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-medium whitespace-nowrap transition-colors max-[26rem]:px-1.5 max-[26rem]:text-[0.8125rem] enabled:hover:bg-surface-muted aria-[current=step]:bg-accent-subtle aria-[current=step]:text-accent disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-5 shrink-0 place-items-center rounded-full border border-line bg-surface text-[0.65rem] tabular-nums max-[26rem]:hidden"
                  >
                    {position + 1}
                  </span>
                  {stepLabels[item]}
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card as="section">
          <CardHeader>
            <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">
              {stepLabels[section]}
            </h2>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6">
            {operation.message &&
              (operation.message.error ? (
                <Alert variant="error">{operation.message.text}</Alert>
              ) : (
                <p
                  role="status"
                  className="rounded-lg border border-positive-line bg-positive-subtle px-3 py-2 text-sm text-positive"
                >
                  {operation.message.text}
                </p>
              ))}
            <div className="space-y-4" key={section}>
              {content}
            </div>
          </CardContent>
        </Card>
      </div>
      {manualAccount && (
        <ManualStatsDialog
          account={manualAccount}
          onClose={() => setManualAccount(undefined)}
          onSave={(account) => {
            updateAccount(account);
            operation.setMessage({
              error: false,
              text: "Self-reported stats saved.",
            });
          }}
        />
      )}
    </section>
  );
}
