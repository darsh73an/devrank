"use client";

import { PageHeader } from "../../../../components/ui/PageLayout";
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
  DEVELOPER_ROLE_METADATA,
  PLATFORM_METADATA,
  platformOwnershipLabels,
  platformOwnershipStatus,
  type PlatformCapabilities,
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
} from "../../../../components/ui";
import { removeResume, updateProfile, uploadResume } from "./actions";
import { Evaluation } from "./Evaluation";
import { ConsentControls } from "./ConsentControls";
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
import { Icon } from "../../../../components/ui/Icon";
import { useOperation } from "../../../../lib/use-operation";
import { inputClass, ManualStatsDialog, PlatformSteps } from "./PlatformSteps";

const stepPurpose = {
  role: [
    "Required",
    "Your target role determines which skills and evidence DevRank assesses.",
  ],
  profile: [
    "Optional",
    "Give context about your experience. You can edit your professional profile separately.",
  ],
  platforms: [
    "Evidence",
    "Link the developer accounts you want DevRank to use as evidence for this role.",
  ],
  verification: [
    "Optional",
    "Confirm ownership where supported so readers can see which accounts belong to you.",
  ],
  resume: [
    "Optional",
    "Store a PDF to make it available if you later grant resume sharing.",
  ],
  projects: [
    "Optional",
    "Add deployed projects that DevRank can check for reachability.",
  ],
  consent: [
    "Required to submit",
    "Choose what DevRank can collect and what you want to share.",
  ],
  evaluation: [
    "Final step",
    "Review your evidence and submit. You can track the outcome here or from your dashboard.",
  ],
} satisfies Record<CandidateOnboardingStep, [string, string]>;

const roleDescriptions = {
  sde: [
    "Algorithms and core engineering",
    "Algorithms, core engineering projects and development practices.",
  ],
  frontend: [
    "Interfaces and web apps",
    "User interfaces, deployed web apps and frontend architecture.",
  ],
  backend: [
    "APIs and databases",
    "API design, databases, testing and service implementation.",
  ],
  full_stack: [
    "Interfaces, APIs and deployments",
    "End-to-end work across interfaces, APIs, databases and deployments.",
  ],
} satisfies Record<keyof typeof DEVELOPER_ROLE_METADATA, [string, string]>;

export function Wizard({
  profile: initialProfile,
  accounts: initialAccounts,
  capabilities,
  consents: initialConsents,
  resume,
  evaluation: initialEvaluation,
  step,
}: {
  profile: CandidateProfile;
  accounts: PlatformAccount[];
  capabilities?: PlatformCapabilities;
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
  const [lastSaved, setLastSaved] = useState(false);
  const [manualAccount, setManualAccount] = useState<PlatformAccount>();
  const changes = useFormChanges();
  const heading = useRef<HTMLHeadingElement>(null);
  const changed = useRef(false);
  const operation = useOperation({ inline: true });
  const index = steps.indexOf(section);
  const furthest = steps.indexOf(profile.onboardingStep);

  useEffect(() => {
    if (changed.current) heading.current?.focus();
  }, [section]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("step") !== section) {
      url.searchParams.set("step", section);
      window.history.replaceState(null, "", url);
    }
    function restore() {
      if (location.pathname !== url.pathname) return;
      changed.current = true;
      setManualAccount(undefined);
      operation.setMessage(undefined);
      setSection(
        resumeStep(
          profile.onboardingStep,
          !!profile.targetRole,
          new URLSearchParams(location.search).get("step") ?? undefined,
        ),
      );
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [
    section,
    profile.onboardingStep,
    profile.targetRole,
    operation.setMessage,
  ]);

  function navigate(destination: CandidateOnboardingStep) {
    changed.current = true;
    operation.setMessage(undefined);
    if (destination !== section) {
      const url = new URL(window.location.href);
      url.searchParams.set("step", destination);
      window.history.pushState(null, "", url);
      setSection(destination);
    }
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
        setLastSaved(true);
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

  const previous = steps[index - 1];
  const nextStepAllowed = (position: number) =>
    position <= Math.max(furthest, 0) &&
    (position === 0 || !!profile.targetRole);

  const formStep =
    section === "role" || section === "profile" || section === "projects";
  const advance = () => {
    if (allowNavigation()) saveAndContinue();
  };

  let content: ReactNode;

  switch (section) {
    case "role":
      content = (
        <form
          id="evaluation-step-form"
          ref={changes.ref}
          inert={operation.busy}
          className="space-y-3"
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
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Target role choices</legend>
            {DeveloperRoleSchema.options.map((role) => {
              const info = DEVELOPER_ROLE_METADATA[role];
              return (
                <label
                  key={role}
                  className="flex min-w-0 cursor-pointer items-start gap-1.5 rounded-lg border border-control p-2 transition-colors sm:gap-3 sm:p-3 hover:bg-surface-muted has-checked:border-accent has-checked:bg-accent-subtle"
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
                    <span className="block text-xs text-foreground-muted sm:hidden">
                      {roleDescriptions[role][0]}
                    </span>
                    <span className="hidden text-sm text-foreground-muted sm:block">
                      {roleDescriptions[role][1]}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </form>
      );
      break;
    case "profile":
      content = (
        <form
          id="evaluation-step-form"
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
            These details help describe your experience and work.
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
        </form>
      );
      break;
    case "platforms":
    case "verification":
      content = (
        <>
          <PlatformSteps
            accounts={accounts}
            capabilities={capabilities}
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
            </div>
          </form>
        </>
      );
      break;
    case "projects":
      content = (
        <form
          id="evaluation-step-form"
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
            <Button
              type="button"
              variant="ghost"
              disabled={operation.busy}
              onClick={advance}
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
            uses public coding activity, selected GitHub and GitLab repository
            signals, deployment reachability, and any self-reported stats you
            add. These inputs support your private score and feedback. Scores
            for recruiters and shared reports use only fetched evidence tied to
            verified accounts. When configured, OpenAI receives selected,
            sanitized assessment signals to help generate feedback.
          </p>
          <ConsentControls
            consents={consents}
            onChange={setConsents}
            operation={operation}
          />
        </>
      );
      break;
    case "evaluation":
      content = (
        <>
          {!evaluation.latestRun && (
            <section
              aria-label="Review assessment inputs"
              className="rounded-lg border border-line bg-canvas p-4"
            >
              <h3 className="font-semibold">Review assessment inputs</h3>
              <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-medium">Target role · required</dt>
                  <dd className="text-foreground-muted">
                    {profile.targetRole
                      ? DEVELOPER_ROLE_METADATA[profile.targetRole].label
                      : "Choose a role"}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Data collection · required</dt>
                  <dd className="text-foreground-muted">
                    {consents.permissions.data_collection
                      ? "Granted"
                      : "Permission needed"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-medium">Platform evidence</dt>
                  <dd className="text-foreground-muted">
                    {accounts.length ? (
                      <ul className="mt-1 flex flex-wrap gap-2">
                        {accounts.map((account) => (
                          <li
                            key={account.platform}
                            className="rounded-md border border-line px-2 py-1 [overflow-wrap:anywhere]"
                          >
                            {PLATFORM_METADATA[account.platform].displayName} ·{" "}
                            {account.handle} ·{" "}
                            {
                              platformOwnershipLabels[
                                platformOwnershipStatus(account)
                              ]
                            }
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "No accounts linked. Missing evidence may affect readiness for your role."
                    )}
                  </dd>
                  <button
                    type="button"
                    className="mt-2 min-h-9 font-medium text-accent underline"
                    disabled={operation.busy}
                    onClick={() => navigate("platforms")}
                  >
                    Review linked accounts
                  </button>
                </div>
                <div>
                  <dt className="font-medium">Live projects · optional</dt>
                  <dd className="text-foreground-muted">
                    {profile.deploymentUrls.length} linked
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">PDF resume · optional</dt>
                  <dd className="text-foreground-muted">
                    {hasResume ? "Stored privately" : "No resume uploaded"}
                  </dd>
                </div>
              </dl>
            </section>
          )}
          <Evaluation
            evaluation={evaluation}
            onEvaluation={setEvaluation}
            consent={consents.permissions.data_collection}
            operation={operation}
            accounts={accounts}
            onManual={setManualAccount}
            onConsent={() => navigate("consent")}
            onPlatforms={() => navigate("platforms")}
            showCheckpoints
            showEvents
            resultAction={
              <Link
                href="/candidate/dashboard#assessment-overview"
                className="action action-primary"
              >
                Review assessment results
              </Link>
            }
          />
          {evaluation.latestRun?.status !== "done" && (
            <Link
              href="/candidate/dashboard"
              className="action action-secondary"
            >
              Back to dashboard
            </Link>
          )}
        </>
      );
      break;
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="Evaluation setup"
        description="Choose a role, add evidence and submit for assessment. You can return to your saved step anytime."
      />
      <div className="grid items-start gap-4 xl:grid-cols-[12.5rem_minmax(0,1fr)]">
        <Card as="nav" className="p-3">
          <p className="text-sm font-semibold">
            Step {index + 1} of {steps.length}
          </p>
          <div className="mt-2 xl:hidden">
            <label className="grid gap-1 text-sm">
              <span className="sr-only">Go to a setup step</span>
              <select
                className={inputClass}
                value={section}
                disabled={operation.busy}
                onChange={(event) => {
                  const destination = steps.find(
                    (item) => item === event.target.value,
                  );
                  if (destination && allowNavigation()) navigate(destination);
                }}
              >
                {steps.map((item, position) => (
                  <option
                    key={item}
                    value={item}
                    disabled={!nextStepAllowed(position)}
                  >
                    {position + 1}. {stepLabels[item]}
                    {position < furthest ? " · Saved" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ol
            aria-label="Evaluation setup steps"
            className="mt-2 hidden space-y-1 xl:block"
          >
            {steps.map((item, position) => (
              <li key={item}>
                <button
                  type="button"
                  aria-label={stepLabels[item]}
                  aria-current={item === section ? "step" : undefined}
                  disabled={operation.busy || !nextStepAllowed(position)}
                  onClick={() => {
                    if (item !== section && allowNavigation()) navigate(item);
                  }}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-medium transition-colors enabled:hover:bg-surface-muted aria-[current=step]:bg-accent-subtle aria-[current=step]:text-accent disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface text-xs"
                  >
                    {position < furthest && item !== section ? (
                      <Icon name="check" className="size-3.5 text-positive" />
                    ) : (
                      position + 1
                    )}
                  </span>
                  <span>
                    {stepLabels[item]}
                    {position < furthest && item !== section && (
                      <span className="sr-only"> · Saved</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <Card as="section">
          <header className="space-y-2 border-b border-line px-4 py-4 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                ref={heading}
                tabIndex={-1}
                className="text-xl font-semibold tracking-tight"
              >
                {stepLabels[section]}
              </h2>
              <Badge>{stepPurpose[section][0]}</Badge>
            </div>
            <p className="max-w-prose text-sm text-foreground-muted">
              {section === "evaluation" && evaluation.latestRun
                ? "View the latest worker status and available actions."
                : stepPurpose[section][1]}
            </p>
          </header>
          <CardContent className="space-y-4 px-4 sm:px-6">
            {operation.busy && (
              <p role="status" className="text-sm text-foreground-muted">
                Saving or checking your information…
              </p>
            )}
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
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              {previous && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={operation.busy}
                  onClick={() => {
                    if (allowNavigation()) navigate(previous);
                  }}
                >
                  Previous
                </Button>
              )}
              {formStep ? (
                <Button
                  type="submit"
                  form="evaluation-step-form"
                  loading={operation.busy}
                >
                  Save and continue
                </Button>
              ) : (
                section !== "evaluation" && (
                  <Button
                    type="button"
                    loading={operation.busy}
                    onClick={advance}
                  >
                    {section === "resume" && !hasResume
                      ? "Skip resume"
                      : "Continue"}
                  </Button>
                )
              )}
            </div>
            {lastSaved && (
              <p className="text-xs text-foreground-muted">Progress saved</p>
            )}
          </footer>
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
