import { describe, expect, it } from "vitest";
import { formatCommitDate, formatRelativeTime } from "./relative-time";

const NOW = new Date(2026, 11, 11, 12, 0, 0).getTime();
const seconds = (ago: number) => NOW / 1000 - ago;

describe("formatRelativeTime", () => {
  it.each([
    [0, "just now"],
    [59, "just now"],
    [60, "1m ago"],
    [3599, "59m ago"],
    [3600, "1h ago"],
    [86399, "23h ago"],
    [86400, "1d ago"],
    [6 * 86400 + 86399, "6d ago"],
  ])("formats %i seconds ago as %s", (ago, expected) => {
    expect(formatRelativeTime(seconds(ago), NOW)).toBe(expected);
  });

  it("treats commits dated in the future as just now", () => {
    expect(formatRelativeTime(seconds(-500), NOW)).toBe("just now");
  });

  it("uses a short date once a week has passed", () => {
    expect(formatRelativeTime(new Date(2026, 10, 20, 9, 0, 0).getTime() / 1000, NOW)).toBe(
      "Nov 20",
    );
  });

  it("adds the year for dates in earlier years", () => {
    expect(formatRelativeTime(new Date(2025, 2, 3, 9, 0, 0).getTime() / 1000, NOW)).toBe(
      "Mar 3, 2025",
    );
  });
});

describe("formatCommitDate", () => {
  it("joins a medium date and a short time with at", () => {
    expect(formatCommitDate(new Date(2026, 11, 11, 22, 22, 0).getTime() / 1000)).toBe(
      "Dec 11, 2026 at 10:22 PM",
    );
  });

  it("formats morning times without a leading zero", () => {
    expect(formatCommitDate(new Date(2025, 2, 3, 9, 5, 0).getTime() / 1000)).toBe(
      "Mar 3, 2025 at 9:05 AM",
    );
  });
});
