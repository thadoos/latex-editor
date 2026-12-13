import { mkdir, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { resolveProjectPath, resolveRealProjectPath, toProjectRelative } from "./paths";

describe("resolveProjectPath", () => {
  const root = resolve("/", "projects", "thesis");

  it("resolves nested relative paths", () => {
    expect(resolveProjectPath(root, "chapters/intro.tex")).toBe(
      join(root, "chapters", "intro.tex"),
    );
  });

  it.each(["", "../outside.tex", "chapters/../../outside.tex", "/etc/passwd", "a\0b", "."])(
    "rejects %j",
    (path) => {
      expect(() => resolveProjectPath(root, path)).toThrow();
    },
  );

  it("formats project-relative paths with forward slashes", () => {
    expect(toProjectRelative(root, join(root, "a", "b.tex"))).toBe("a/b.tex");
  });
});

describe("resolveRealProjectPath", () => {
  it("accepts existing and not-yet-existing files inside the project", async () => {
    const root = await makeProject({ "main.tex": "x" });
    await expect(resolveRealProjectPath(root, "main.tex")).resolves.toBe(join(root, "main.tex"));
    await expect(resolveRealProjectPath(root, "new/file.tex")).resolves.toBe(
      join(root, "new", "file.tex"),
    );
  });

  it("rejects symlinks that lead outside the project", async () => {
    const outside = await makeProject({ "secret.txt": "secret" });
    const root = await makeProject({});
    await symlink(join(outside, "secret.txt"), join(root, "link.txt"));
    await mkdir(join(root, "dir"));
    await symlink(outside, join(root, "dir", "escape"));
    await expect(resolveRealProjectPath(root, "link.txt")).rejects.toThrow(/outside/);
    await expect(resolveRealProjectPath(root, "dir/escape/secret.txt")).rejects.toThrow(/outside/);
  });
});
