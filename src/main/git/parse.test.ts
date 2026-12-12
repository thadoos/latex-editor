import { describe, expect, it } from "vitest";
import {
  parseIndexStages,
  parseLineChanges,
  parseLog,
  parseNameStatus,
  parseStatusV2,
} from "./parse";

const H = "1".repeat(40);
const entry = (xy: string, path: string) => `1 ${xy} N... 100644 100644 100644 ${H} ${H} ${path}`;

function status(...records: string[]): string {
  return records.join("\0") + "\0";
}

describe("parseStatusV2", () => {
  it("parses an unstaged modification", () => {
    const result = parseStatusV2(status("# branch.head main", entry(".M", "a.tex")), "");
    expect(result.branch).toBe("main");
    expect(result.staged).toEqual([]);
    expect(result.unstaged).toEqual([{ path: "a.tex", originalPath: null, kind: "modified" }]);
  });

  it("parses a staged addition", () => {
    const result = parseStatusV2(status(entry("A.", "new.tex")), "");
    expect(result.staged).toEqual([{ path: "new.tex", originalPath: null, kind: "added" }]);
    expect(result.unstaged).toEqual([]);
  });

  it("lists a file with both sides modified in both lists", () => {
    const result = parseStatusV2(status(entry("MM", "a.tex")), "");
    expect(result.staged).toEqual([{ path: "a.tex", originalPath: null, kind: "modified" }]);
    expect(result.unstaged).toEqual([{ path: "a.tex", originalPath: null, kind: "modified" }]);
  });

  it("parses deletions and type changes", () => {
    const result = parseStatusV2(status(entry("D.", "gone.tex"), entry(".T", "link")), "");
    expect(result.staged).toEqual([{ path: "gone.tex", originalPath: null, kind: "deleted" }]);
    expect(result.unstaged).toEqual([{ path: "link", originalPath: null, kind: "typechange" }]);
  });

  it("parses a rename with its original path", () => {
    const rename = `2 R. N... 100644 100644 100644 ${H} ${H} R100 new name.tex`;
    const result = parseStatusV2(status(rename, "old name.tex"), "");
    expect(result.staged).toEqual([
      { path: "new name.tex", originalPath: "old name.tex", kind: "renamed" },
    ]);
  });

  it("parses untracked files", () => {
    const result = parseStatusV2(status("? notes.txt"), "");
    expect(result.unstaged).toEqual([{ path: "notes.txt", originalPath: null, kind: "untracked" }]);
  });

  it("parses unmerged entries as conflicted", () => {
    const unmerged = `u UU N... 100644 100644 100644 100644 ${H} ${H} ${H} c.tex`;
    const result = parseStatusV2(status(unmerged), "");
    expect(result.unstaged).toEqual([{ path: "c.tex", originalPath: null, kind: "conflicted" }]);
    expect(result.staged).toEqual([]);
  });

  it("keeps the XY code of unmerged records", () => {
    const codes = ["DD", "AU", "UD", "UA", "DU", "AA", "UU"];
    const records = codes.map(
      (code) => `u ${code} N... 100644 100755 120000 100644 ${H} ${H} ${H} ${code}.tex`,
    );
    expect(parseStatusV2(status(...records), "").unmerged).toEqual(
      codes.map((code) => ({
        path: `${code}.tex`,
        code,
        modes: ["100644", "100755", "120000"],
      })),
    );
  });

  it("counts unmerged records outside the prefix", () => {
    const unmerged = (path: string) =>
      `u UU N... 100644 100644 100644 100644 ${H} ${H} ${H} ${path}`;
    const result = parseStatusV2(
      status(unmerged("paper/a.tex"), unmerged("other/b.tex")),
      "paper/",
    );
    expect(result.unmerged.map((record) => record.path)).toEqual(["paper/a.tex", "other/b.tex"]);
    expect(result.unstaged.map((change) => change.path)).toEqual(["a.tex"]);
  });

  it("reports a detached head as no branch", () => {
    expect(parseStatusV2(status("# branch.head (detached)"), "").branch).toBeNull();
  });

  it("reports an initial branch as having no commits", () => {
    const result = parseStatusV2(status("# branch.oid (initial)", "# branch.head main"), "");
    expect(result.hasCommits).toBe(false);
    expect(result.branch).toBe("main");
  });

  it("reports commits when the branch has an oid", () => {
    expect(parseStatusV2(status(`# branch.oid ${H}`), "").hasCommits).toBe(true);
  });

  it("parses upstream and ahead/behind", () => {
    const result = parseStatusV2(
      status("# branch.head main", "# branch.upstream origin/main", "# branch.ab +2 -1"),
      "",
    );
    expect(result.upstream).toBe("origin/main");
    expect(result.ahead).toBe(2);
    expect(result.behind).toBe(1);
  });

  it("no upstream gives null and zero counts", () => {
    const result = parseStatusV2(status("# branch.head main"), "");
    expect(result.upstream).toBeNull();
    expect(result.ahead).toBe(0);
    expect(result.behind).toBe(0);
  });

  it("ahead only", () => {
    const result = parseStatusV2(status("# branch.upstream origin/main", "# branch.ab +3 -0"), "");
    expect(result.ahead).toBe(3);
    expect(result.behind).toBe(0);
  });

  it("behind only", () => {
    const result = parseStatusV2(status("# branch.upstream origin/main", "# branch.ab +0 -4"), "");
    expect(result.ahead).toBe(0);
    expect(result.behind).toBe(4);
  });

  it("keeps paths with spaces, unicode and a leading dash", () => {
    const result = parseStatusV2(
      status(entry(".M", "my file ü.tex"), "? -dash.tex", entry(".M", "dir/-x y")),
      "",
    );
    expect(result.unstaged.map((c) => c.path)).toEqual(["my file ü.tex", "-dash.tex", "dir/-x y"]);
  });

  it("strips the prefix and drops entries outside it", () => {
    const result = parseStatusV2(
      status(entry(".M", "paper/a.tex"), entry(".M", "other/b.tex"), "? paper/sub/c.tex"),
      "paper/",
    );
    expect(result.unstaged.map((c) => c.path)).toEqual(["a.tex", "sub/c.tex"]);
  });

  it("drops the original path when it lies outside the prefix", () => {
    const rename = `2 R. N... 100644 100644 100644 ${H} ${H} R100 paper/new.tex`;
    const result = parseStatusV2(status(rename, "other/old.tex"), "paper/");
    expect(result.staged).toEqual([{ path: "new.tex", originalPath: null, kind: "renamed" }]);
  });
});

describe("parseLog", () => {
  const record = (fields: readonly string[]) => fields.join("\x1f") + "\x1e";

  it("parses a root commit with no parents", () => {
    const [commit] = parseLog(record(["a".repeat(40), "", "Ann", "1700000000", "", "first"]));
    expect(commit).toEqual({
      hash: "a".repeat(40),
      shortHash: "aaaaaaa",
      parents: [],
      authorName: "Ann",
      date: 1700000000,
      subject: "first",
      refs: [],
    });
  });

  it("parses a merge with two parents and multiple records", () => {
    const output =
      record(["m".repeat(40), `${"a".repeat(40)} ${"b".repeat(40)}`, "Bob", "5", "", "merge"]) +
      "\n" +
      record(["a".repeat(40), "", "Ann", "4", "", "first"]);
    const commits = parseLog(output);
    expect(commits).toHaveLength(2);
    expect(commits[0]?.parents).toEqual(["a".repeat(40), "b".repeat(40)]);
  });

  it("splits refs", () => {
    const [commit] = parseLog(
      record(["c".repeat(40), "", "Ann", "1", "HEAD -> main, tag: v1, origin/main", "s"]),
    );
    expect(commit?.refs).toEqual(["HEAD -> main", "tag: v1", "origin/main"]);
  });

  it("returns an empty list for empty output", () => {
    expect(parseLog("")).toEqual([]);
  });
});

describe("parseNameStatus", () => {
  it("parses modify, add and delete", () => {
    expect(parseNameStatus("M\0a.tex\0A\0b.tex\0D\0c.tex\0", "")).toEqual([
      { path: "a.tex", originalPath: null, kind: "modified" },
      { path: "b.tex", originalPath: null, kind: "added" },
      { path: "c.tex", originalPath: null, kind: "deleted" },
    ]);
  });

  it("parses renames with old and new paths", () => {
    expect(parseNameStatus("R100\0old.tex\0new.tex\0M\0z.tex\0", "")).toEqual([
      { path: "new.tex", originalPath: "old.tex", kind: "renamed" },
      { path: "z.tex", originalPath: null, kind: "modified" },
    ]);
  });

  it("applies the prefix", () => {
    expect(parseNameStatus("M\0paper/a.tex\0M\0other/b.tex\0", "paper/")).toEqual([
      { path: "a.tex", originalPath: null, kind: "modified" },
    ]);
  });

  it("returns an empty list for empty output", () => {
    expect(parseNameStatus("", "")).toEqual([]);
  });
});

describe("parseLineChanges", () => {
  it("parses an added hunk", () => {
    expect(parseLineChanges("@@ -3,0 +4,2 @@\n+a\n+b\n")).toEqual([
      { kind: "added", startLine: 4, endLine: 5 },
    ]);
  });

  it("parses a modified hunk", () => {
    expect(parseLineChanges("@@ -2,2 +2,3 @@\n-a\n-b\n+c\n+d\n+e\n")).toEqual([
      { kind: "modified", startLine: 2, endLine: 4 },
    ]);
  });

  it("parses a deleted hunk on the following line", () => {
    expect(parseLineChanges("@@ -4,2 +3,0 @@\n-a\n-b\n")).toEqual([
      { kind: "deleted", startLine: 4, endLine: 4 },
    ]);
  });

  it("clamps a deletion at the start of the file to line 1", () => {
    expect(parseLineChanges("@@ -1,2 +0,0 @@\n-a\n-b\n")).toEqual([
      { kind: "deleted", startLine: 1, endLine: 1 },
    ]);
  });

  it("defaults omitted counts to 1", () => {
    expect(parseLineChanges("@@ -5 +5 @@\n-a\n+b\n")).toEqual([
      { kind: "modified", startLine: 5, endLine: 5 },
    ]);
    expect(parseLineChanges("@@ -5,0 +6 @@\n+b\n")).toEqual([
      { kind: "added", startLine: 6, endLine: 6 },
    ]);
    expect(parseLineChanges("@@ -5 +4,0 @@\n-b\n")).toEqual([
      { kind: "deleted", startLine: 5, endLine: 5 },
    ]);
  });

  it("parses multiple hunks and ignores headers and CRLF endings", () => {
    const diff = [
      "diff --git a/a.tex b/a.tex",
      "index 1..2 100644",
      "--- a/a.tex",
      "+++ b/a.tex",
      "@@ -2 +2 @@\r",
      "-a\r",
      "+b\r",
      "\\ No newline at end of file",
      "@@ -9,0 +10,2 @@ context",
      "+x",
      "+y",
    ].join("\n");
    expect(parseLineChanges(diff)).toEqual([
      { kind: "modified", startLine: 2, endLine: 2 },
      { kind: "added", startLine: 10, endLine: 11 },
    ]);
  });

  it("returns nothing for an empty diff", () => {
    expect(parseLineChanges("")).toEqual([]);
  });
});

describe("parseIndexStages", () => {
  it("groups stages into conflict codes", () => {
    const entry = (mode: string, stage: number, path: string) =>
      `${mode} ${"a".repeat(40)} ${String(stage)}\t${path}\0`;
    const output = [
      entry("100644", 1, "both.tex"),
      entry("100644", 2, "both.tex"),
      entry("100644", 3, "both.tex"),
      entry("100644", 1, "gone there.tex"),
      entry("100755", 2, "gone there.tex"),
      entry("160000", 3, "module"),
    ].join("");
    expect(parseIndexStages(output)).toEqual([
      { path: "both.tex", code: "UU", modes: ["100644", "100644", "100644"] },
      { path: "gone there.tex", code: "UD", modes: ["100644", "100755", "000000"] },
      { path: "module", code: "UA", modes: ["000000", "000000", "160000"] },
    ]);
  });

  it("ignores malformed entries", () => {
    expect(parseIndexStages(["garbage", "100644 abc 0\tclean.tex", ""].join("\0"))).toEqual([]);
  });
});
