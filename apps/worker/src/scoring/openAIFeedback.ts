import {
  createStructuredResponseClient,
  structuredFormat,
} from "../ai/structuredResponse";
import {
  feedbackSelectionSchema,
  renderGroundedFeedback,
  type FeedbackCatalog,
} from "./feedbackGrounding";

// Bump the prompt version for changes to the instructions or finding catalog.
const promptVersion = 1;
const schemaVersion = 1;
const format = structuredFormat("candidate_feedback", feedbackSelectionSchema);

const instructions = [
  "Create feedback for the target developer role using only the provided findings.",
  "Return finding references only. Never return prose, numerical scores, or readiness classifications.",
  "Choose up to four strengths and up to four gaps in order of relevance. Include each category when options are available.",
  "Set the summary to the most important selected finding for this role.",
  "Set the action plan to one to four selected findings, prioritizing a gap when available. Use at most one per component.",
].join(" ");

export function createOpenAIFeedback(
  env: NodeJS.ProcessEnv = process.env,
  fetchResponse: typeof fetch = fetch,
) {
  const provider = createStructuredResponseClient(env, fetchResponse);
  if (!provider) return;
  return {
    modelVersion: `openai:${provider.model}:prompt-v${promptVersion}:schema-v${schemaVersion}`,
    async generate(
      catalog: FeedbackCatalog,
      beforeRequest: () => Promise<void>,
      signal?: AbortSignal,
    ) {
      const selection = await provider.request(
        {
          instructions,
          input: JSON.stringify(catalog),
          format,
        },
        beforeRequest,
        signal,
      );
      return renderGroundedFeedback(catalog, selection);
    },
  };
}

export type OpenAIFeedback = NonNullable<
  ReturnType<typeof createOpenAIFeedback>
>;
