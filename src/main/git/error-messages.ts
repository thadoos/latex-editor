export type GitNetworkOperation = "fetch" | "push";

interface ErrorRule {
  readonly pattern: RegExp;
  readonly message: string;
}

const RULES: readonly ErrorRule[] = [
  {
    pattern:
      /Authentication failed|Permission denied \(publickey|could not read Username|terminal prompts disabled/,
    message:
      "Authentication failed. Set up a credential helper or SSH key in a terminal, then try again.",
  },
  {
    pattern: /\[rejected\]|non-fast-forward|fetch first/,
    message: "Push rejected: the remote has new commits. Pull first.",
  },
  {
    pattern: /no upstream branch|no tracking information/,
    message: "This branch has no upstream branch.",
  },
  {
    pattern:
      /Could not resolve host|unable to access|Connection refused|does not appear to be a git repository/,
    message: "Could not reach the remote. Check the URL and your connection.",
  },
];

export const IDENTITY_MARKERS = [
  "Please tell me who you are",
  "unable to auto-detect email",
  "auto-detection is disabled",
  "Author identity unknown",
];

export const IDENTITY_MESSAGE = [
  "Git needs your name and email to commit. Run these in a terminal, then try again:",
  'git config --global user.name "Your Name"',
  'git config --global user.email "you@example.com"',
].join("\n");

const UNTRACKED_MARKER = "untracked working tree files would be overwritten";

const MERGE_RULES: readonly ErrorRule[] = [
  {
    pattern: /would be overwritten by merge/,
    message: "Commit your changes first, then pull again.",
  },
  {
    pattern: /unrelated histories/,
    message: "The remote history is unrelated to this one, so it can't be merged here.",
  },
  { pattern: new RegExp(IDENTITY_MARKERS.join("|")), message: IDENTITY_MESSAGE },
  { pattern: /unmerged files/, message: "Resolve the conflicted files first." },
  {
    pattern: /not something we can merge|no such ref/,
    message: "The upstream branch no longer exists on the remote.",
  },
];

const TIMEOUT_MESSAGE = "The operation timed out. Check your connection and try again.";
const TAIL_LINES = 3;

export function tailLines(output: string): string {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .slice(-TAIL_LINES)
    .join(" ");
}

export function mapMergeError(stderr: string): string {
  if (stderr.includes(UNTRACKED_MARKER)) {
    const names = stderr
      .split(/\r?\n/)
      .filter((line) => line.startsWith("\t"))
      .map((line) => line.trim());
    return `Untracked files are in the way. Move or commit them, then pull again: ${names.join(", ")}`;
  }
  const rule = MERGE_RULES.find(({ pattern }) => pattern.test(stderr));
  return rule?.message ?? (tailLines(stderr) || "Git merge failed");
}

export function mapGitError(
  operation: GitNetworkOperation,
  stderr: string,
  timedOut: boolean,
): string {
  if (timedOut) return TIMEOUT_MESSAGE;
  const rule = RULES.find(({ pattern }) => pattern.test(stderr));
  if (rule) return rule.message;
  return tailLines(stderr) || `Git ${operation} failed`;
}
