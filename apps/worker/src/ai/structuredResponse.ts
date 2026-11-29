import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { readJson, retryAfterTime } from "../collectors/http";

export function structuredFormat(name: string, output: z.ZodType) {
  const schema = z.toJSONSchema(output, { target: "draft-7" });
  delete schema.$schema;
  return { type: "json_schema", name, strict: true, schema };
}

function boundedInt(min: number, max: number, fallback: number) {
  return z.coerce.number().int().min(min).max(max).catch(fallback);
}

const configSchema = z.object({
  OPENAI_MODEL: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._:-]{1,128}$/)
    .catch("gpt-5.4-mini-2026-03-17"),
  OPENAI_TIMEOUT_MS: boundedInt(1, 30_000, 8_000),
  OPENAI_MAX_RETRIES: boundedInt(0, 3, 1),
  OPENAI_MAX_OUTPUT_TOKENS: boundedInt(128, 2_048, 512),
});

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(
    z.object({
      type: z.string(),
      role: z.string().optional(),
      content: z
        .array(z.object({ type: z.string(), text: z.string().optional() }))
        .optional(),
    }),
  ),
});

class InvalidResponse extends Error {}

const maxRetryDelayMs = 2_000;

export function createStructuredResponseClient(
  env: NodeJS.ProcessEnv = process.env,
  fetchResponse: typeof fetch = fetch,
) {
  const key = env.OPENAI_API_KEY?.trim();
  if (!key) return;
  const {
    OPENAI_MODEL: model,
    OPENAI_TIMEOUT_MS: timeoutMs,
    OPENAI_MAX_RETRIES: maxRetries,
    OPENAI_MAX_OUTPUT_TOKENS: maxOutputTokens,
  } = configSchema.parse(env);

  return {
    model,
    async request(
      prompt: {
        instructions: string;
        input: string;
        format: ReturnType<typeof structuredFormat>;
        maxInputTokens?: number;
      },
      beforeRequest: () => Promise<void>,
      signal?: AbortSignal,
    ): Promise<unknown> {
      const body = JSON.stringify({
        model,
        store: false,
        tools: [],
        instructions: prompt.instructions,
        input: prompt.input,
        max_output_tokens: maxOutputTokens,
        text: { format: prompt.format },
      });
      // Each input token consumes at least one encoded byte. Count the whole
      // request, including the output schema, and reserve space for framing.
      if (
        prompt.maxInputTokens !== undefined &&
        Buffer.byteLength(body) + 256 > prompt.maxInputTokens
      )
        return;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        signal?.throwIfAborted();
        await beforeRequest();
        signal?.throwIfAborted();
        const timeout = AbortSignal.timeout(timeoutMs);
        const requestSignal = signal
          ? AbortSignal.any([signal, timeout])
          : timeout;
        let retryMs = 250 * 2 ** attempt;
        try {
          const response = await fetchResponse(
            "https://api.openai.com/v1/responses",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
              },
              body,
              signal: requestSignal,
              redirect: "error",
            },
          );
          if (response.ok) {
            const envelope = await readJson(
              response,
              () => new InvalidResponse(),
            );
            const { data } = responseSchema.safeParse(envelope);
            const messages = data?.output.filter(
              ({ type }) => type === "message",
            );
            if (
              messages?.length !== 1 ||
              messages[0].role !== "assistant" ||
              data?.output.some(
                ({ type }) => type !== "message" && type !== "reasoning",
              )
            )
              return;
            const content = messages[0].content;
            if (
              content?.length !== 1 ||
              content[0].type !== "output_text" ||
              !content[0].text
            )
              return;
            try {
              return JSON.parse(content[0].text) as unknown;
            } catch (error) {
              if (error instanceof SyntaxError) return;
              throw error;
            }
          }
          void response.body?.cancel().catch(() => {});
          const { status } = response;
          if (status !== 408 && status !== 429 && status < 500) return;
          const now = Date.now();
          retryMs = Math.max(
            retryMs,
            retryAfterTime(response.headers, now) - now,
          );
        } catch (error) {
          signal?.throwIfAborted();
          if (error instanceof InvalidResponse) return;
        }
        if (attempt === maxRetries || retryMs > maxRetryDelayMs) return;
        await delay(retryMs, undefined, { signal });
      }
    },
  };
}
