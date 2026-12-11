export type GitNetworkOperation = "fetch" | "pull" | "push" | "sync";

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
    pattern: /Not possible to fast-forward|divergent branches/,
    message: "Can't fast-forward. Pull in a terminal to merge or rebase.",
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

const TIMEOUT_MESSAGE = "The operation timed out. Check your connection and try again.";
const TAIL_LINES = 3;

export function mapGitError(
  operation: GitNetworkOperation,
  stderr: string,
  timedOut: boolean,
): string {
  if (timedOut) return TIMEOUT_MESSAGE;
  const rule = RULES.find(({ pattern }) => pattern.test(stderr));
  if (rule) return rule.message;
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return lines.length === 0 ? `Git ${operation} failed` : lines.slice(-TAIL_LINES).join(" ");
}
