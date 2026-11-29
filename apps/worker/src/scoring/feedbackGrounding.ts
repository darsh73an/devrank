import { DEVELOPER_ROLE_METADATA } from "@devrank/contracts";
import { z } from "zod";
import {
  componentLabels,
  deterministicFeedbackSchema,
  hashScoringData,
  type FeedbackEvidence,
} from "./feedback";

export const feedbackSelectionSchema = z.strictObject({
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  actionPlan: z.array(z.string()),
});

type Component = keyof typeof componentLabels;
type Finding = {
  ref: string;
  kind: "strength" | "gap";
  component: Component;
  claim: string;
  nextStep: string;
  required: boolean;
};

const observations: Record<Component, string> = {
  codingProfile: "The assessment recorded problem-solving or contest activity.",
  projectDepth:
    "The repository scan found a qualifying project implementation.",
  githubActivity:
    "The assessment recorded candidate-authored default-branch commits in a qualifying repository.",
  frameworkRepos:
    "The scanner detected a frontend framework in a qualifying repository.",
  deployedProjects:
    "The deployment probe confirmed a successful HTTP response.",
  apiProjects: "The scanner detected API routes in a qualifying repository.",
  databaseEvidence: "The scanner detected a database schema or migrations.",
  testingAndDocker:
    "The scanner found evidence of tests, CI, or container configuration.",
};

const nextSteps: Record<Component, string> = {
  codingProfile:
    "Practice a problem where you need to handle edge cases, then record the result on a supported platform.",
  projectDepth:
    "Implement a feature end to end and add tests for its main flow and a failure case.",
  githubActivity:
    "Commit a feature change and its tests to the default branch of a qualifying repository.",
  frameworkRepos:
    "Implement a framework-based UI flow with loading, empty, and error states, and add a test for the flow.",
  deployedProjects:
    "Submit a reachable HTTPS project URL and add a smoke test for its main workflow.",
  apiProjects:
    "Implement an API endpoint and test successful requests, invalid input, and error responses.",
  databaseEvidence:
    "Commit a database schema and a migration, then verify the migration against a clean database.",
  testingAndDocker:
    "Add a test for a core feature and run it in CI. Verify that the project builds from its container configuration.",
};

export function buildFeedbackCatalog({
  role,
  components,
  readyThreshold,
}: FeedbackEvidence) {
  const findings: Finding[] = [];
  // Iterate the fixed component vocabulary so the prompt has a bounded size.
  for (const key of Object.keys(componentLabels) as Component[]) {
    const component = components.find((item) => item.key === key);
    if (!component) continue;
    const { status, rawScore, isLowerBound, isRequired: required } = component;
    const common = { component: key, nextStep: nextSteps[key], required };
    if (status === "observed" && rawScore !== null && rawScore > 0) {
      findings.push({
        ...common,
        ref: `strength-${key}`,
        kind: "strength",
        claim: observations[key],
      });
    }
    if (
      status !== "observed" ||
      rawScore === null ||
      rawScore === 0 ||
      rawScore < readyThreshold
    ) {
      const label = componentLabels[key];
      const claim =
        status === "missing"
          ? `This assessment has no evidence for ${label}.`
          : status === "unavailable" || rawScore === null
            ? `The assessment could not confirm evidence for ${label}.`
            : isLowerBound
              ? `The assessment has incomplete coverage for ${label}.`
              : `The evidence for ${label} leaves room for development.`;
      findings.push({ ...common, ref: `gap-${key}`, kind: "gap", claim });
    }
  }
  return { role, findings };
}

export type FeedbackCatalog = ReturnType<typeof buildFeedbackCatalog>;
type FeedbackContent = z.infer<typeof deterministicFeedbackSchema>;
const maxFindings = 4;

/** The provider selects references. The application authors every published claim. */
export function renderGroundedFeedback(
  catalog: FeedbackCatalog,
  input: unknown,
): FeedbackContent | undefined {
  const parsed = feedbackSelectionSchema.safeParse(input);
  if (!parsed.success) return;
  const { summary, strengths, gaps, actionPlan } = parsed.data;
  const allowed = new Map(catalog.findings.map((item) => [item.ref, item]));
  function select(refs: string[], kind?: Finding["kind"]) {
    if (refs.length > maxFindings || new Set(refs).size !== refs.length) return;
    const selected: Finding[] = [];
    for (const ref of refs) {
      const item = allowed.get(ref);
      if (!item || (kind && item.kind !== kind)) return;
      selected.push(item);
    }
    return selected;
  }
  const positives = select(strengths, "strength");
  const negatives = select(gaps, "gap");
  const actions = select(actionPlan);
  const focus = allowed.get(summary);
  const featured = new Set([...strengths, ...gaps]);
  if (
    !positives ||
    !negatives ||
    !actions?.length ||
    !focus ||
    !featured.has(summary)
  )
    return;
  if (
    catalog.findings.some(({ kind }) => kind === "strength") &&
    !positives.length
  )
    return;
  if (catalog.findings.some(({ kind }) => kind === "gap") && !negatives.length)
    return;
  if (actions.some(({ ref }) => !featured.has(ref))) return;
  if (gaps.length && !actions.some(({ kind }) => kind === "gap")) return;
  if (
    new Set(actions.map(({ component }) => component)).size !== actions.length
  )
    return;

  const cite = (item: Finding, text = item.claim) => `${text} [${item.ref}]`;
  return deterministicFeedbackSchema.parse({
    summary: `${DEVELOPER_ROLE_METADATA[catalog.role].label} assessment. ${cite(focus)}`,
    strengths: positives.map((item) => cite(item)),
    gaps: negatives.map((item) => cite(item)),
    actionPlan: actions.map((item) => ({
      title: `Develop ${componentLabels[item.component]}`,
      description: cite(item, item.nextStep),
      priority:
        item.kind === "gap" ? (item.required ? "high" : "medium") : "low",
      targetComponent: item.component,
    })),
    groundingCitations: [...positives, ...negatives].map((item) => ({
      sourceType: "score_component",
      sourceId: item.component,
      label: `[${item.ref}] ${componentLabels[item.component]}`,
      detail: item.claim,
    })),
  });
}

export function readGroundedCache(catalog: FeedbackCatalog, row: unknown) {
  const { data } = deterministicFeedbackSchema.safeParse(row);
  if (!data) return;
  const ref = (value: string) => /\[([a-zA-Z-]+)\]$/.exec(value)?.[1];
  const verified = renderGroundedFeedback(catalog, {
    summary: ref(data.summary),
    strengths: data.strengths.map(ref),
    gaps: data.gaps.map(ref),
    actionPlan: data.actionPlan.map(({ description }) => ref(description)),
  });
  if (verified && hashScoringData(verified) === hashScoringData(data))
    return verified;
}
