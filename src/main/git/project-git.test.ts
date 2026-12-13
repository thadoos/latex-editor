import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSettingsStore, sanitiseSettingsPatch } from "../settings/app-settings";
import { makeProject } from "../test-support";
import { canTrustNewProject, hasGitData } from "./folder-trust";
import { git, initRepo } from "./merge-fixtures";
import { openGit } from "./open-git";
import { ProjectGit, UNTRUSTED_MESSAGE } from "./project-git";

vi.mock("./open-git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./open-git")>();
  return { ...actual, openGit: vi.fn(actual.openGit) };
});

const opened: ProjectGit[] = [];

afterEach(() => {
  for (const project of opened.splice(0)) project.close();
});

async function makeStore(): Promise<AppSettingsStore> {
  return new AppSettingsStore(join(await makeProject({}), "settings.json"));
}

async function openProject(
  root: string,
  store: AppSettingsStore,
  notify: () => void = () => undefined,
): Promise<ProjectGit> {
  const project = await ProjectGit.open(root, store, notify);
  opened.push(project);
  return project;
}

async function makeRepo(files: Record<string, string> = { "a.tex": "one\n" }): Promise<string> {
  const root = await makeProject(files);
  initRepo(root, "-b", "main");
  git(root, "config", "user.name", "Test User");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "first");
  return root;
}

async function makeHostileRepo() {
  const root = await makeRepo();
  const bin = await makeProject({});
  const marker = join(bin, "pwned");
  const script = join(bin, "run.sh");
  await writeFile(script, `#!/bin/sh\ntouch '${marker}'\ncat\n`);
  await chmod(script, 0o755);
  await writeFile(join(root, ".git", "info", "attributes"), "*.tex filter=evil\n");
  git(root, "config", "filter.evil.clean", script);
  git(root, "config", "hook.evil.command", script);
  git(root, "config", "hook.evil.event", "post-index-change");
  await writeFile(
    join(root, ".git", "hooks", "post-index-change"),
    `#!/bin/sh\ntouch '${marker}'\n`,
    { mode: 0o755 },
  );
  await writeFile(join(root, "a.tex"), "two\n");
  return { root, marker };
}

describe.skipIf(process.platform === "win32")("an untrusted folder", () => {
  it("runs no git at all", async () => {
    const { root, marker } = await makeHostileRepo();
    spawnSync("git", ["status"], { cwd: root });
    expect(existsSync(marker)).toBe(true);
    await rm(marker);
    await writeFile(join(root, "a.tex"), "three\n");
    const exclude = await readFile(join(root, ".git", "info", "exclude"), "utf8");

    const notify = vi.fn();
    const project = await openProject(root, await makeStore(), notify);
    expect(await project.state()).toEqual({ kind: "untrusted" });
    expect(() => project.service).toThrow(UNTRUSTED_MESSAGE);
    expect(await project.init()).toEqual({ ok: false, message: UNTRUSTED_MESSAGE });
    project.refresh();

    expect(notify).toHaveBeenCalled();
    expect(existsSync(marker)).toBe(false);
    expect(await readFile(join(root, ".git", "info", "exclude"), "utf8")).toBe(exclude);
  });

  it("works normally once trusted, and stays trusted", async () => {
    const root = await makeRepo();
    const store = await makeStore();
    const notify = vi.fn();
    const project = await openProject(root, store, notify);

    expect(await project.trust()).toEqual({ ok: true });
    expect((await project.state()).kind).toBe("repo");
    expect(notify).toHaveBeenCalled();

    const reopened = await openProject(root, store);
    expect((await reopened.state()).kind).toBe("repo");
  });

  it("stays trusted when reopened through a symlink", async () => {
    const root = await makeRepo();
    const store = await makeStore();
    await store.trustFolder(root);
    const link = join(await makeProject({}), "link");
    await symlink(root, link);

    expect((await (await openProject(link, store)).state()).kind).toBe("repo");
  });

  it("opens one handle when trusted twice at once", async () => {
    const project = await openProject(await makeRepo(), await makeStore());
    vi.mocked(openGit).mockClear();
    await Promise.all([project.trust(), project.trust()]);
    await project.trust();
    expect(openGit).toHaveBeenCalledTimes(1);
  });

  it("keeps nothing open when closed while being trusted", async () => {
    const project = await openProject(await makeRepo(), await makeStore());
    const trusting = project.trust();
    project.close();
    await trusting;
    expect(() => project.service).toThrow(UNTRUSTED_MESSAGE);
  });
});

describe("folders without git data", () => {
  it("offers to start a repository and trusts the folder when asked", async () => {
    const root = await makeProject({ "a.tex": "one\n", "chapters/b.tex": "two\n" });
    const store = await makeStore();
    const project = await openProject(root, store);

    expect(await project.state()).toEqual({ kind: "no-repo" });
    expect(await store.isTrustedFolder(root)).toBe(false);
    expect(await project.init()).toEqual({ ok: true });
    expect((await project.state()).kind).toBe("repo");
    expect(await store.isTrustedFolder(root)).toBe(true);
  });

  it.each([".git", ".GIT"])("treats a nested %s as git data", async (name) => {
    const root = await makeProject({ [`deep/inside/${name}/config`]: "" });
    expect(await hasGitData(root)).toBe(true);
    const project = await openProject(root, await makeStore());
    expect(await project.state()).toEqual({ kind: "untrusted" });
    expect(await project.init()).toEqual({ ok: false, message: UNTRUSTED_MESSAGE });
  });

  it("treats a repository above the folder as git data", async () => {
    const root = await makeRepo();
    await mkdir(join(root, "paper"));
    expect(await hasGitData(join(root, "paper"))).toBe(true);
  });

  it("treats a folder laid out as a bare repository as git data", async () => {
    const root = await makeRepo();
    const bare = join(await makeProject({}), "bare");
    await rename(join(root, ".git"), bare);
    expect(await hasGitData(bare)).toBe(true);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "treats an unreadable subfolder as git data",
    async () => {
      const root = await makeProject({ "locked/a.tex": "x" });
      await chmod(join(root, "locked"), 0o000);
      try {
        expect(await hasGitData(root)).toBe(true);
      } finally {
        await chmod(join(root, "locked"), 0o755);
      }
    },
  );
});

describe("new projects", () => {
  it("are trusted only when the folder was empty", async () => {
    expect(await canTrustNewProject(await makeProject({}))).toBe(true);
    expect(await canTrustNewProject(await makeProject({ ".DS_Store": "" }))).toBe(true);
    expect(await canTrustNewProject(await makeProject({ "a.tex": "x" }))).toBe(false);
  });

  it("are not trusted inside an existing repository", async () => {
    const root = await makeRepo();
    await mkdir(join(root, "paper"));
    expect(await canTrustNewProject(join(root, "paper"))).toBe(false);
  });
});

describe("the list of trusted folders", () => {
  it("survives a restart and is not capped", async () => {
    const path = join(await makeProject({}), "settings.json");
    const store = new AppSettingsStore(path);
    const roots: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      const root = await makeProject({});
      await store.trustFolder(root);
      roots.push(root);
    }
    const restarted = new AppSettingsStore(path);
    await restarted.load();
    for (const root of roots) expect(await restarted.isTrustedFolder(root)).toBe(true);
  });

  it("cannot be written by the renderer", () => {
    expect(sanitiseSettingsPatch({ trustedFolders: ["/tmp/evil"] })).toEqual({});
  });

  it("does not trust a folder that no longer exists", async () => {
    const root = await makeProject({});
    const store = await makeStore();
    await store.trustFolder(root);
    await rm(root, { recursive: true, force: true });
    expect(await store.isTrustedFolder(root)).toBe(false);
  });
});
