const REMOTE_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const URL_FORBIDDEN_PATTERN = /[\s\0]/;
const BLOCKED_TRANSPORTS = ["ext::", "fd::"];

export function validateRemoteName(name: string): string | null {
  if (name === "") return "Enter a remote name";
  if (name.startsWith("-")) return "Remote name must not start with a dash";
  if (!REMOTE_NAME_PATTERN.test(name)) {
    return "Remote name may only contain letters, digits, dots, dashes and underscores";
  }
  return null;
}

export function validateRemoteUrl(url: string): string | null {
  if (url === "") return "Enter a remote URL";
  if (url.startsWith("-")) return "Remote URL must not start with a dash";
  if (URL_FORBIDDEN_PATTERN.test(url)) return "Remote URL must not contain whitespace";
  const lower = url.toLowerCase();
  if (BLOCKED_TRANSPORTS.some((transport) => lower.startsWith(transport))) {
    return "This remote URL transport is not allowed";
  }
  return null;
}
