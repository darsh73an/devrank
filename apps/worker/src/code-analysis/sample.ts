import { z } from "zod";
import { sourceFileKind } from "../collectors/github/repositorySignals";

const sampleLimitsSchema = z.object({
  maxFiles: z.coerce.number().int().min(1).max(16).catch(6),
  maxFileBytes: z.coerce
    .number()
    .int()
    .min(1)
    .max(64 * 1024)
    .catch(8 * 1024),
  maxTotalBytes: z.coerce
    .number()
    .int()
    .min(1)
    .max(256 * 1024)
    .catch(24 * 1024),
});

export type SampleLimits = z.infer<typeof sampleLimitsSchema>;
// Invalidate the scanner cache when sampling or structural extraction changes.
export const sampleVersion = "sample-v1";

export function sampleLimitsFromEnv(env: NodeJS.ProcessEnv) {
  return sampleLimitsSchema.parse({
    maxFiles: env.CODE_ANALYSIS_MAX_FILES,
    maxFileBytes: env.CODE_ANALYSIS_MAX_FILE_BYTES,
    maxTotalBytes: env.CODE_ANALYSIS_MAX_TOTAL_BYTES,
  });
}

export const observationSchema = z.enum([
  "api_routes",
  "callable_declarations",
  "error_handling",
  "architecture_layout",
  "imports",
  "unit_tests",
  "integration_tests",
  "branching",
  "large_module",
]);
type Observation = z.infer<typeof observationSchema>;

const excludedPath =
  /(?:^|\/)(?:\.[^/]*|(?:generated|gen|__generated__|dependencies|deps|third[-_]?party|external|vendor|node_modules|dist|build|target|out|coverage|bundles?|fixtures|snapshots?|dumps?|private|credentials?|secrets?|keys?|certs?|config(?:uration)?|assets?)(?:\/|$))|(?:^|[\/._-])(?:readme|env(?:ironment)?|credentials?|secrets?|tokens?|keys?|certs?|passwords?|generated|min|bundle)(?:[\/._-]|$)|\.d\.[cm]?ts$/i;
const sensitivePatterns = [
  /-----BEGIN [A-Z ]{0,40}(?:PRIVATE KEY|CERTIFICATE)-----/i,
  /\b(?:github_pat_|gh[pousr]_|sk-(?:proj-|svcacct-)?)[a-z0-9_-]{12,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/i,
  /\b(?:api[_-]?key|access[_-]?token|secret|password|passwd|credential|private[_-]?key)\s*[=:]\s*["'][^"'\s]{3,}/i,
  /\b[a-z][a-z0-9+.-]{0,32}:\/\/[^\s/:"'@]{1,128}:[^\s/"'@]{1,256}@/i,
  /\b[\w.+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,63}\b/i,
];
const hasSensitiveContent = (text: string) =>
  sensitivePatterns.some((pattern) => pattern.test(text));
const safePath = z
  .string()
  .min(1)
  .max(240)
  .regex(/^[a-z0-9_./-]+$/i)
  .refine(
    (path) =>
      !excludedPath.test(path) &&
      !hasSensitiveContent(path) &&
      !!sourceFileKind(path) &&
      path.split("/").every((part) => part && part !== "." && part !== ".."),
  );
const fileSchema = z.strictObject({
  path: safePath,
  blobSha: z.string().regex(/^[a-f0-9]{40}$/),
  size: z
    .number()
    .int()
    .min(1)
    .max(64 * 1024),
  observations: z
    .array(observationSchema)
    .min(1)
    .max(observationSchema.options.length)
    .refine((items) => new Set(items).size === items.length),
});
export const codeSampleSchema = z
  .array(fileSchema)
  .max(16)
  .refine(
    (files) =>
      new Set(files.map(({ path }) => path)).size === files.length &&
      files.reduce((total, file) => total + file.size, 0) <= 256 * 1024,
  );
export type CodeSample = z.infer<typeof codeSampleSchema>;

const generatedHeader =
  /@generated|code generated|auto[- ]generated|generated (?:by|file|code)|do not edit/i;
const controlCharacters =
  /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u;

type SourceFile = { path: string; sha: string; size?: number };
type ScannerCitation = { path: string; blobSha: string; signal: string };

/** Select from the scanner's verified blobs and retain only bounded structural observations. */
export function buildCodeSample<T extends SourceFile>(
  files: T[],
  textFor: (file: T) => string | undefined,
  stripComments: (text: string) => string,
  citations: ScannerCitation[],
  limits: SampleLimits,
): CodeSample {
  const cited = new Map<string, Set<Observation>>();
  for (const { path, blobSha, signal } of citations) {
    if (
      !(
        [
          "api_routes",
          "architecture_layout",
          "unit_tests",
          "integration_tests",
        ] as string[]
      ).includes(signal)
    )
      continue;
    const key = `${path}:${blobSha.toLowerCase()}`;
    const signals = cited.get(key) ?? new Set<Observation>();
    signals.add(observationSchema.parse(signal));
    cited.set(key, signals);
  }
  const key = (file: T) => `${file.path}:${file.sha.toLowerCase()}`;
  const eligible = files
    .filter(
      ({ path, size }) =>
        size && size <= limits.maxFileBytes && safePath.safeParse(path).success,
    )
    .sort((a, b) => Number(cited.has(key(b))) - Number(cited.has(key(a))));
  const source = eligible.filter(
    ({ path }) => sourceFileKind(path) === "source",
  );
  const tests = eligible.filter(({ path }) => sourceFileKind(path) === "test");
  const sample: CodeSample = [];
  const seen = new Set<string>();
  let remaining = limits.maxTotalBytes;
  let inspected = 0;
  function inspect(file?: T) {
    if (!file?.size || file.size > remaining || inspected >= limits.maxFiles)
      return;
    const blobSha = file.sha.toLowerCase();
    if (seen.has(blobSha)) return;
    seen.add(blobSha);
    inspected++;
    remaining -= file.size;
    const raw = textFor(file);
    if (
      !raw ||
      Buffer.byteLength(raw) > file.size ||
      controlCharacters.test(raw) ||
      generatedHeader.test(raw.slice(0, 1024)) ||
      hasSensitiveContent(raw)
    )
      return;
    const code = stripComments(raw).replace(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
      (literal) => literal.replace(/[^\n]/g, " "),
    );
    const observations = new Set(cited.get(key(file)));
    if (sourceFileKind(file.path) === "source") {
      if (/\b(?:function|class|def|func|fn)\s+\w+|\)\s*=>/.test(code))
        observations.add("callable_declarations");
      if (/\b(?:catch|except)\b/.test(code)) observations.add("error_handling");
      if (/^\s*(?:import|from)\s+\w/m.test(code)) observations.add("imports");
      if (
        (code.match(/\b(?:if|switch|case|elif|for|while)\b/g)?.length ?? 0) >= 4
      )
        observations.add("branching");
      if (code.split("\n").filter((line) => line.trim()).length >= 120)
        observations.add("large_module");
    }
    if (observations.size)
      sample.push({
        path: file.path,
        blobSha,
        size: file.size,
        observations: [...observations].sort(),
      });
  }
  for (
    let index = 0;
    index < Math.max(source.length, tests.length) &&
    inspected < limits.maxFiles &&
    remaining > 0;
    index++
  ) {
    inspect(source[index]);
    inspect(tests[index]);
  }
  return codeSampleSchema.parse(sample);
}
