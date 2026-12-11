const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;
const WEEK = 7 * DAY;

const SAME_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const OTHER_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function formatRelativeTime(unixSeconds: number, nowMs: number): string {
  const elapsed = nowMs / 1000 - unixSeconds;
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${String(Math.floor(elapsed / MINUTE))}m ago`;
  if (elapsed < DAY) return `${String(Math.floor(elapsed / HOUR))}h ago`;
  if (elapsed < WEEK) return `${String(Math.floor(elapsed / DAY))}d ago`;
  const date = new Date(unixSeconds * 1000);
  const sameYear = date.getFullYear() === new Date(nowMs).getFullYear();
  return (sameYear ? SAME_YEAR : OTHER_YEAR).format(date);
}

const COMMIT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const COMMIT_TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

export function formatCommitDate(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  return `${COMMIT_DAY.format(date)} at ${COMMIT_TIME.format(date)}`;
}
