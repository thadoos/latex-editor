import { execFileSync, spawnSync } from "node:child_process";
import { access, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { GitRepository } from "./repository";
import { runGit, type RunGitOptions, type RunGitResult } from "./run-git";

vi.mock("./run-git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./run-git")>();
  return { ...actual, runGit: vi.fn(actual.runGit) };
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function configure(cwd: string): void {
  git(cwd, "config", "user.name", "Test User");
  git(cwd, "config", "user.email", "test@example.com");
  git(cwd, "config", "commit.gpgsign", "false");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function makeBare(): Promise<string> {
  const bare = await makeProject({});
  git(bare, "init", "--bare", "-q", "-b", "main");
  return bare;
}

async function makeWork(files: Record<string, string> = { "a.tex": "one\n" }): Promise<string> {
  const work = await makeProject(files);
  git(work, "init", "-q", "-b", "main");
  configure(work);
  return work;
}

function commitAll(cwd: string, message: string): void {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
}

async function makeConnected() {
  const bare = await makeBare();
  const work = await makeWork();
  commitAll(work, "first");
  git(work, "remote", "add", "origin", bare);
  git(work, "push", "-q", "-u", "origin", "main");
  const other = await makeProject({});
  git(other, "clone", "-q", bare, ".");
  configure(other);
  return { bare, work, other };
}

async function pushFromOther(other: string, file: string, content: string): Promise<void> {
  await writeFile(join(other, file), content);
  commitAll(other, `add ${file}`);
  git(other, "push", "-q");
}

async function statusOf(repo: GitRepository) {
  const state = await repo.state();
  if (state.kind !== "repo") throw new Error(`expected repo, got ${state.kind}`);
  return state.status;
}

describe("GitRepository network operations", () => {
  it("fetch brings in remote commits and status shows behind", async () => {
    const { work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    const repo = await GitRepository.open(work);
    expect(await repo.fetch()).toEqual({ ok: true });
    const status = await statusOf(repo);
    expect(status.behind).toBe(1);
    expect(status.ahead).toBe(0);
    expect(status.upstream).toBe("origin/main");
    expect(await exists(join(work, "b.tex"))).toBe(false);
  });

  it("pull fast-forwards", async () => {
    const { work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    const repo = await GitRepository.open(work);
    expect(await repo.pull()).toEqual({ ok: true });
    expect(await readFile(join(work, "b.tex"), "utf8")).toBe("two\n");
    expect((await statusOf(repo)).behind).toBe(0);
  });

  it("pull refuses when diverged with the mapped message", async () => {
    const { work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    await writeFile(join(work, "c.tex"), "three\n");
    commitAll(work, "local");
    const repo = await GitRepository.open(work);
    expect(await repo.pull()).toEqual({
      ok: false,
      message: "Can't fast-forward. Pull in a terminal to merge or rebase.",
    });
  });

  it("push sets upstream the first time", async () => {
    const bare = await makeBare();
    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "origin", bare);
    const repo = await GitRepository.open(work);
    expect((await statusOf(repo)).upstream).toBeNull();
    expect(await repo.push()).toEqual({ ok: true });
    const status = await statusOf(repo);
    expect(status.upstream).toBe("origin/main");
    expect(git(bare, "rev-parse", "main")).toBe(git(work, "rev-parse", "HEAD"));
  });

  it("push after a local commit updates the remote and ahead becomes 0", async () => {
    const { bare, work } = await makeConnected();
    await writeFile(join(work, "c.tex"), "three\n");
    commitAll(work, "local");
    const repo = await GitRepository.open(work);
    expect((await statusOf(repo)).ahead).toBe(1);
    expect(await repo.push()).toEqual({ ok: true });
    expect((await statusOf(repo)).ahead).toBe(0);
    expect(git(bare, "rev-parse", "main")).toBe(git(work, "rev-parse", "HEAD"));
  });

  it("push rejected when remote moved with the mapped message", async () => {
    const { work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    await writeFile(join(work, "c.tex"), "three\n");
    commitAll(work, "local");
    const repo = await GitRepository.open(work);
    expect(await repo.push()).toEqual({
      ok: false,
      message: "Push rejected: the remote has new commits. Pull first.",
    });
  });

  it("sync pulls then pushes", async () => {
    const { bare, work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    const repo = await GitRepository.open(work);
    expect(await repo.sync()).toEqual({ ok: true });
    expect(await readFile(join(work, "b.tex"), "utf8")).toBe("two\n");
    await writeFile(join(work, "c.tex"), "three\n");
    commitAll(work, "local");
    expect(await repo.sync()).toEqual({ ok: true });
    expect(git(bare, "rev-parse", "main")).toBe(git(work, "rev-parse", "HEAD"));
  });

  it("sync stops at the pull failure and does not push", async () => {
    const { bare, work, other } = await makeConnected();
    await pushFromOther(other, "b.tex", "two\n");
    const remoteHead = git(bare, "rev-parse", "main");
    await writeFile(join(work, "c.tex"), "three\n");
    commitAll(work, "local");
    const repo = await GitRepository.open(work);
    const result = await repo.sync();
    expect(result.ok).toBe(false);
    expect(git(bare, "rev-parse", "main")).toBe(remoteHead);
  });

  it("sync without an upstream skips pull and publishes", async () => {
    const bare = await makeBare();
    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "origin", bare);
    const repo = await GitRepository.open(work);
    expect(await repo.sync()).toEqual({ ok: true });
    expect((await statusOf(repo)).upstream).toBe("origin/main");
  });

  it("no remote returns No remote configured", async () => {
    const work = await makeWork();
    commitAll(work, "first");
    const repo = await GitRepository.open(work);
    const expected = { ok: false, message: "No remote configured." };
    expect(await repo.fetch()).toEqual(expected);
    expect(await repo.pull()).toEqual(expected);
    expect(await repo.push()).toEqual(expected);
    expect(await repo.sync()).toEqual(expected);
  });

  it("unborn repo returns the first-commit message", async () => {
    const bare = await makeBare();
    const work = await makeWork();
    git(work, "remote", "add", "origin", bare);
    const repo = await GitRepository.open(work);
    const expected = { ok: false, message: "Make a first commit before syncing." };
    expect(await repo.pull()).toEqual(expected);
    expect(await repo.push()).toEqual(expected);
    expect(await repo.sync()).toEqual(expected);
  });

  it("detached HEAD returns the branch message", async () => {
    const { work } = await makeConnected();
    git(work, "checkout", "-q", "--detach");
    const repo = await GitRepository.open(work);
    const expected = { ok: false, message: "Switch to a branch first." };
    expect(await repo.pull()).toEqual(expected);
    expect(await repo.push()).toEqual(expected);
    expect(await repo.sync()).toEqual(expected);
  });

  it("push without upstream and multiple remotes but no origin explains itself", async () => {
    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "one", await makeBare());
    git(work, "remote", "add", "two", await makeBare());
    const repo = await GitRepository.open(work);
    expect(await repo.push()).toEqual({
      ok: false,
      message: "Multiple remotes and no origin; push from a terminal.",
    });
  });

  it("push without upstream uses the only remote when it is not called origin", async () => {
    const bare = await makeBare();
    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "backup", bare);
    const repo = await GitRepository.open(work);
    expect(await repo.push()).toEqual({ ok: true });
    expect((await statusOf(repo)).upstream).toBe("backup/main");
  });

  it("a remote URL pointing at a nonexistent path gives the unreachable message", async () => {
    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "origin", join(work, "does-not-exist.git"));
    const repo = await GitRepository.open(work);
    expect(await repo.fetch()).toEqual({
      ok: false,
      message: "Could not reach the remote. Check the URL and your connection.",
    });
  });

  it("ext:: transport is refused and no command runs", async () => {
    const markerDir = await makeProject({});
    const marker = join(markerDir, "pwned");
    const payload = `ext::sh -c touch% ${marker}`;

    const control = await makeWork();
    commitAll(control, "first");
    git(control, "remote", "add", "origin", payload);
    spawnSync("git", ["-c", "protocol.ext.allow=always", "fetch", "origin"], { cwd: control });
    expect(await exists(marker)).toBe(true);
    await rm(marker);

    const work = await makeWork();
    commitAll(work, "first");
    git(work, "remote", "add", "origin", payload);
    const repo = await GitRepository.open(work);
    const results = [await repo.fetch(), await repo.pull(), await repo.push(), await repo.sync()];
    for (const result of results) expect(result.ok).toBe(false);
    expect(await exists(marker)).toBe(false);
  });

  describe("repository-defined commands", () => {
    async function blockedCase(configure: (work: string, marker: string) => void | Promise<void>) {
      const { work } = await makeConnected();
      const markerDir = await makeProject({});
      const marker = join(markerDir, "pwned");
      await configure(work, marker);
      const repo = await GitRepository.open(work);
      const results = [await repo.fetch(), await repo.pull(), await repo.push(), await repo.sync()];
      return { results, marker };
    }

    it("blocks all network operations when core.sshCommand is set locally", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "remote", "set-url", "origin", "ssh://example.invalid/repo.git");
        git(work, "config", "--local", "core.sshCommand", `touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("core.sshcommand");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks all network operations when remote.origin.uploadpack is set locally", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "config", "--local", "remote.origin.uploadpack", `touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("remote.origin.uploadpack");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks remote.<name>.receivepack and keeps the remote name case", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "remote", "add", "Up.Stream", "/nonexistent.git");
        git(work, "config", "--local", "remote.Up.Stream.receivepack", `touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("remote.Up.Stream.receivepack");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks a sshCommand pulled in through include.path", async () => {
      const { results, marker } = await blockedCase(async (work, file) => {
        const evil = join(await makeProject({}), "evil.cfg");
        await writeFile(evil, `[core]\n\tsshCommand = touch ${file}\n`);
        git(work, "remote", "set-url", "origin", "ssh://example.invalid/repo.git");
        git(work, "config", "--local", "include.path", evil);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("core.sshcommand");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks a sshCommand pulled in through includeIf", async () => {
      const { results, marker } = await blockedCase(async (work, file) => {
        const evil = join(await makeProject({}), "evil.cfg");
        await writeFile(evil, `[core]\n\tsshCommand = touch ${file}\n`);
        git(work, "remote", "set-url", "origin", "ssh://example.invalid/repo.git");
        const gitdir = `${await realpath(work)}/.git`;
        git(work, "config", "--local", `includeIf.gitdir:${gitdir}.path`, evil);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("core.sshcommand");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks a local core.askPass", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "config", "--local", "core.askPass", `touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("core.askpass");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks a local shell credential.helper", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "config", "--local", "credential.helper", `!touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("credential.helper");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("blocks a local shell credential.<url>.helper", async () => {
      const { results, marker } = await blockedCase((work, file) => {
        git(work, "config", "--local", "credential.https://example.com.helper", `!touch ${file}`);
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("credential.https://example.com.helper");
      }
      expect(await exists(marker)).toBe(false);
    });

    it("does not block global-scope custom commands", async () => {
      const { work, other } = await makeConnected();
      const globalConfig = join(await makeProject({}), "gitconfig");
      await writeFile(globalConfig, "[core]\n\tsshCommand = ssh\n\taskPass = /bin/true\n");
      vi.stubEnv("GIT_CONFIG_GLOBAL", globalConfig);
      try {
        await pushFromOther(other, "b.tex", "two\n");
        const repo = await GitRepository.open(work);
        expect(await repo.fetch()).toEqual({ ok: true });
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("does not block global-scope credential helpers with options", async () => {
      const { work, other } = await makeConnected();
      const globalConfig = join(await makeProject({}), "gitconfig");
      await writeFile(
        globalConfig,
        "[credential]\n\thelper = store --file=/home/u/.creds\n\thelper = cache --socket=/tmp/s\n",
      );
      vi.stubEnv("GIT_CONFIG_GLOBAL", globalConfig);
      try {
        await pushFromOther(other, "b.tex", "two\n");
        const repo = await GitRepository.open(work);
        expect(await repo.fetch()).toEqual({ ok: true });
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it.each([
      ["osxkeychain", "credential.helper"],
      ["store", "credential.helper"],
      ["cache", "credential.helper"],
      ["cache --timeout=3600", "credential.helper"],
      ["cache --timeout=3600", "credential.https://example.com.helper"],
      ["", "credential.helper"],
    ])("allows the local credential helper %j", async (value, key) => {
      const { work } = await makeConnected();
      git(work, "config", "--local", key, value);
      const repo = await GitRepository.open(work);
      expect(await repo.fetch()).toEqual({ ok: true });
    });

    it.each([
      "/tmp/evil",
      "./evil",
      "!echo x",
      "foo",
      "store; touch x",
      "cache --timeout=$(id)",
      "store --file=/home/u/.creds",
      "cache --socket=/tmp/s",
      "cache --timeout=3600 --file=x",
      "osxkeychain --foo",
    ])("blocks the local credential helper %j", async (value) => {
      const { results, marker } = await blockedCase((work, file) => {
        git(
          work,
          "config",
          "--local",
          "credential.helper",
          value.replace("touch x", `touch ${file}`),
        );
      });
      for (const result of results) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.message).toContain("credential.helper");
      }
      expect(await exists(marker)).toBe(false);
    });

    it.each(["gpg.program", "gpg.openpgp.program", "gpg.x509.program", "gpg.ssh.program"])(
      "blocks a local %s",
      async (key) => {
        const { results, marker } = await blockedCase((work, file) => {
          git(work, "config", "--local", key, `touch ${file}`);
        });
        for (const result of results) {
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.message).toContain(key);
        }
        expect(await exists(marker)).toBe(false);
      },
    );

    it("blocks network operations when the repository config is malformed", async () => {
      const { work } = await makeConnected();
      const marker = join(await makeProject({}), "pwned");
      await writeFile(
        join(work, ".git", "config"),
        `garbage line\n[core]\n\tsshCommand = touch ${marker}\n`,
      );
      const repo = await GitRepository.open(work);
      const results = [await repo.fetch(), await repo.pull(), await repo.push(), await repo.sync()];
      for (const result of results) expect(result.ok).toBe(false);
      expect(await exists(marker)).toBe(false);
    });

    describe("when the config probe cannot be trusted", () => {
      const unverified = {
        ok: false,
        message:
          "Could not verify the repository config (git too old or config unreadable). Network operations are blocked.",
      };

      function isProbe(options: RunGitOptions): boolean {
        return options.args.includes("--get-regexp");
      }

      async function runBlocked(probe: (real: Promise<RunGitResult>) => Promise<RunGitResult>) {
        const { work } = await makeConnected();
        const actual = await vi.importActual<typeof import("./run-git")>("./run-git");
        const networkCalls: RunGitOptions[] = [];
        vi.mocked(runGit).mockImplementation((options) => {
          if (options.network === true) networkCalls.push(options);
          const real = actual.runGit(options);
          return isProbe(options) ? probe(real) : real;
        });
        try {
          const repo = await GitRepository.open(work);
          const results = [
            await repo.fetch(),
            await repo.pull(),
            await repo.push(),
            await repo.sync(),
          ];
          return { results, networkCalls };
        } finally {
          vi.mocked(runGit).mockReset();
          vi.mocked(runGit).mockImplementation(actual.runGit);
        }
      }

      it("blocks on exit code 128", async () => {
        const { results, networkCalls } = await runBlocked(async (real) => ({
          ...(await real),
          exitCode: 128,
        }));
        for (const result of results) expect(result).toEqual(unverified);
        expect(networkCalls).toEqual([]);
      });

      it("blocks on a timeout", async () => {
        const { results, networkCalls } = await runBlocked(async (real) => ({
          ...(await real),
          exitCode: null,
          timedOut: true,
        }));
        for (const result of results) expect(result).toEqual(unverified);
        expect(networkCalls).toEqual([]);
      });

      it("blocks on a spawn error", async () => {
        const { results, networkCalls } = await runBlocked(async (real) => {
          await real;
          throw new Error("spawn failed");
        });
        for (const result of results) expect(result).toEqual(unverified);
        expect(networkCalls).toEqual([]);
      });
    });

    it("does not block a local credential.helper or ordinary config", async () => {
      const { work, other } = await makeConnected();
      git(work, "config", "--local", "credential.helper", "store");
      git(work, "config", "--local", "pull.rebase", "false");
      await pushFromOther(other, "b.tex", "two\n");
      const repo = await GitRepository.open(work);
      expect(await repo.fetch()).toEqual({ ok: true });
      expect(await repo.sync()).toEqual({ ok: true });
    });
  });
});
