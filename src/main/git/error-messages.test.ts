import { describe, expect, it } from "vitest";
import { mapGitError, mapMergeError } from "./error-messages";

describe("mapGitError", () => {
  it("reports a timeout first", () => {
    expect(mapGitError("fetch", "Authentication failed", true)).toMatch(/timed out/i);
  });

  it.each([
    "fatal: Authentication failed for 'https://x'",
    "git@host: Permission denied (publickey).",
    "fatal: could not read Username for 'https://x'",
    "fatal: terminal prompts disabled",
  ])("maps authentication: %s", (stderr) => {
    expect(mapGitError("fetch", stderr, false)).toBe(
      "Authentication failed. Set up a credential helper or SSH key in a terminal, then try again.",
    );
  });

  it.each([
    " ! [rejected]        main -> main (fetch first)",
    "error: failed to push some refs (non-fast-forward)",
    "hint: fetch first",
  ])("maps rejected push: %s", (stderr) => {
    expect(mapGitError("push", stderr, false)).toBe(
      "Push rejected: the remote has new commits. Pull first.",
    );
  });

  it("maps no upstream", () => {
    expect(
      mapGitError("fetch", "There is no tracking information for the current branch.", false),
    ).toBe("This branch has no upstream branch.");
    expect(mapGitError("push", "fatal: The current branch x has no upstream branch.", false)).toBe(
      "This branch has no upstream branch.",
    );
  });

  it.each([
    "fatal: Could not resolve host: example.invalid",
    "fatal: unable to access 'https://x/': failed",
    "ssh: connect: Connection refused",
    "fatal: '/nope' does not appear to be a git repository",
  ])("maps unreachable: %s", (stderr) => {
    expect(mapGitError("fetch", stderr, false)).toBe(
      "Could not reach the remote. Check the URL and your connection.",
    );
  });

  it("falls back to the last three non-empty lines", () => {
    expect(mapGitError("fetch", "one\n\ntwo\nthree\nfour\n\n", false)).toBe("two three four");
  });

  it("falls back to a generic message for empty stderr", () => {
    expect(mapGitError("fetch", "", false)).toBe("Git fetch failed");
  });
});

describe("mapMergeError", () => {
  it.each([
    [
      "error: The following untracked working tree files would be overwritten by merge:\n\ta.tex\n\tb c.tex\nAborting",
      "Untracked files are in the way. Move or commit them, then pull again: a.tex, b c.tex",
    ],
    [
      "error: Your local changes to the following files would be overwritten by merge:\n\ta.tex",
      "Commit your changes first, then pull again.",
    ],
    [
      "error: Merging is not possible because you have unmerged files.",
      "Resolve the conflicted files first.",
    ],
    [
      "merge: @{upstream} - not something we can merge",
      "The upstream branch no longer exists on the remote.",
    ],
    ["one\ntwo\n\nthree\nfour\n", "two three four"],
  ])("maps %j", (stderr, message) => {
    expect(mapMergeError(stderr)).toBe(message);
  });
});
