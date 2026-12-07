const quoted = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g;
const placeholder =
  /^(?:todo|tbd|fixme|placeholder|dummy\s+file|coming\s+soon|work\s+in\s+progress|(?:replace|add)\s+(?:this|me|(?:your\s+)?(?:content|code)(?:\s+here)?))[.!: ]*$/i;

export function placeholderText(text: string) {
  return placeholder.test(text.replace(/^#+\s*/, "").trim());
}

export function hasDocumentation(text: string) {
  const lines = text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  return lines.some((line) => {
    const trimmed = line.trim();
    return (
      /[\p{L}\p{N}]/u.test(trimmed) &&
      !/^(?:#+\s|[=-]+$|```)/.test(trimmed) &&
      !placeholderText(trimmed)
    );
  });
}

export function starterSource(text: string) {
  const greeting =
    /^(?:console\.log|print|puts|fmt\.Println)\(\s*(["'`])hello,?\s+world[!.]?\1\s*\)\s*;?$/i;
  if (greeting.test(text)) return true;
  const goMain =
    /^package\s+main\s+import\s+"fmt"\s+func\s+main\(\)\s*\{\s*([^{}]+)\}$/;
  const go = goMain.exec(text);
  if (go) return greeting.test(go[1].trim());
  return /^(?:import\s+React\s+from\s+["']react["'];?\s*)?(?:export\s+default\s+)?function\s+App\s*\(\)\s*\{\s*return\s+\(?\s*<h1>\s*(?:hello,?\s+world[!.]?|react app)\s*<\/h1>\s*\)?\s*;?\s*\}\s*(?:export\s+default\s+App\s*;?)?$/i.test(
    text,
  );
}

export function starterManifest(text: string) {
  try {
    const manifest: unknown = JSON.parse(text);
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
      return false;
    return Object.entries(manifest).every(([key, value]) => {
      if (/^(?:name|version|private|type|main|license|description)$/.test(key))
        return true;
      if (
        /^(?:dependencies|devDependencies)$/.test(key) &&
        value &&
        typeof value === "object"
      ) {
        return Object.keys(value).every((name) =>
          /^(?:react(?:-dom|-scripts)?|next|vite|@vitejs\/plugin-react|vue|@vitejs\/plugin-vue|typescript|@types\/react(?:-dom)?)$/.test(
            name,
          ),
        );
      }
      if (key === "scripts" && value && typeof value === "object") {
        return Object.entries(value).every(
          ([name, command]) =>
            /^(?:dev|start|build|preview)$/.test(name) &&
            typeof command === "string" &&
            /^(?:vite(?:\s+(?:dev|build|preview))?|next\s+(?:dev|start|build)|react-scripts\s+(?:start|build)|node\s+(?:[\w./-]+)\.[cm]?js)$/.test(
              command,
            ),
        );
      }
      return false;
    });
  } catch {
    return false;
  }
}

export function starterReadme(text: string) {
  return (
    placeholderText(text) ||
    /^#\s*(?:hello,?\s+world[!.]?|starter(?:\s+template)?|template|todo|tbd)\s*$/i.test(
      text,
    )
  );
}

export function starterHousekeeping(path: string) {
  return /^(?:\.gitignore|\.gitattributes|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|license(?:\.[\w-]+)?)$/i.test(
    path,
  );
}

type TrackedFile = {
  path: string;
  type: "blob" | "tree" | "commit";
  mode: string;
  size?: number;
  sha: string;
};
type QualityExclusion = {
  reason: "empty_repository" | "starter_template";
  files: { path: string; blobSha: string }[];
};

export function repositoryQualityExclusion(
  inventory: { tree: TrackedFile[]; truncated: boolean } | null,
  textFor: (file: TrackedFile) => string | undefined,
): QualityExclusion | null {
  if (!inventory || inventory.truncated) return null;
  const trackedFiles = inventory.tree.filter(({ type }) => type !== "tree");
  const nonempty = trackedFiles.filter(
    ({ type, mode, size }) =>
      type !== "blob" || mode === "120000" || size !== 0,
  );
  if (!nonempty.length) return { reason: "empty_repository", files: [] };

  const starterFiles = [];
  for (const file of nonempty) {
    const { path, sha, mode } = file;
    // Unknown assets, source files and unavailable blobs prevent a starter-only conclusion.
    if (!/^100(?:644|755)$/.test(mode)) return null;
    if (starterHousekeeping(path)) continue;
    const text = textFor(file);
    if (text === undefined) return null;
    if (path === "package.json" && starterManifest(text)) continue;
    if (/^readme(?:\.[^.]+)?$/i.test(path)) {
      if (!starterReadme(text)) return null;
    } else if (!starterSource(text)) {
      return null;
    }
    starterFiles.push({ path, blobSha: sha });
  }
  return starterFiles.length
    ? {
        reason: "starter_template",
        files: starterFiles.sort((a, b) =>
          a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
        ),
      }
    : null;
}

export function meaningfulCommands(text: string) {
  // Keep separators inside quoted shell arguments intact. This only parses text.
  const separators =
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|&&|\|\||[;\n]/g;
  const commands: string[] = [];
  let start = 0;
  for (const match of text.matchAll(separators)) {
    if (/^["'`]/.test(match[0])) continue;
    commands.push(text.slice(start, match.index));
    start = match.index + match[0].length;
  }
  commands.push(text.slice(start));
  return commands
    .map((command) => command.trim().replace(/^(['"])([^]*?)\1$/, "$2"))
    .filter(
      (command) =>
        command &&
        !/^(?:#|(?:echo|printf|true|false|exit|set)\b|:(?:\s|$)|\|[+-]?$|>[+-]?$)/i.test(
          command,
        ),
    );
}

export function hasTestAssertion(text: string) {
  // Mask strings before looking for assertions so example text is never a test.
  const code = withoutDisabledTests(
    text.replace(quoted, '""').replace(/(?:^|[ \t])#[^\n]*/gm, ""),
  );

  for (const [, call, statement] of code.matchAll(
    /\b(?:expect|assert(?:[A-Z_]\w*|\.\w+)?|require\.\w+|Assert\.\w+|self\.assert\w+)\s*\(\s*([^\n)]*)|\bassert[ \t]+([^\n]+)/g,
  )) {
    if (
      (call ?? statement)
        .split(",")
        .some((operand) =>
          /^(?!(?:true|false|null|none|undefined)\b)[a-z_$][\w$]*/i.test(
            operand.trim(),
          ),
        )
    )
      return true;
  }
  return /\bif\s+[^\n{}]+\{[^}]*\bt\.(?:Errorf?|Fatalf?|Fail)\s*\(/.test(code);
}

function withoutDisabledTests(code: string) {
  let end = 0;
  let active = "";
  for (const match of code.matchAll(
    /\b(?:(?:it|test|describe)\.(?:skip|todo)|x(?:it|test|describe))\s*\(/g,
  )) {
    if (match.index < end) continue;
    active += code.slice(end, match.index);
    end = match.index + match[0].length;
    for (let depth = 1; end < code.length && depth; end++) {
      if (code[end] === "(") depth++;
      if (code[end] === ")") depth--;
    }
    active += "\n";
  }
  return active + code.slice(end);
}
