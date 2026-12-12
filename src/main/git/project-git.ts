import type { GitActionResult, GitState } from "../../shared/git";
import { hasGitData } from "./folder-trust";
import type { GitService } from "./git-service";
import { openGit, type GitHandle } from "./open-git";
import type { GitRepositoryOptions } from "./repository";

export const UNTRUSTED_MESSAGE = "Trust this folder to use source control.";

export interface FolderTrust {
  isTrustedFolder(root: string): Promise<boolean>;
  trustFolder(root: string): Promise<void>;
}

export class ProjectGit {
  readonly #root: string;
  readonly #trust: FolderTrust;
  readonly #notify: () => void;
  readonly #options: GitRepositoryOptions;
  #handle: GitHandle | null = null;
  #opening: Promise<GitHandle> | null = null;
  #closed = false;

  private constructor(
    root: string,
    trust: FolderTrust,
    notify: () => void,
    options: GitRepositoryOptions,
  ) {
    this.#root = root;
    this.#trust = trust;
    this.#notify = notify;
    this.#options = options;
  }

  static async open(
    root: string,
    trust: FolderTrust,
    notify: () => void,
    options: GitRepositoryOptions = {},
  ): Promise<ProjectGit> {
    const project = new ProjectGit(root, trust, notify, options);
    if (await trust.isTrustedFolder(root)) await project.#start();
    return project;
  }

  get service(): GitService {
    if (this.#handle === null) throw new Error(UNTRUSTED_MESSAGE);
    return this.#handle.service;
  }

  async state(): Promise<GitState> {
    if (this.#handle !== null) return this.#handle.service.state();
    return { kind: (await hasGitData(this.#root)) ? "untrusted" : "no-repo" };
  }

  async trust(): Promise<GitActionResult> {
    try {
      await this.#trust.trustFolder(this.#root);
      if (!this.#closed) await this.#start();
      this.#notify();
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async init(): Promise<GitActionResult> {
    if (this.#handle === null) {
      if (await hasGitData(this.#root)) return { ok: false, message: UNTRUSTED_MESSAGE };
      const trusted = await this.trust();
      if (!trusted.ok) return trusted;
    }
    const handle = await this.#start();
    const result = await handle.service.init();
    if (result.ok) await handle.watch();
    return result;
  }

  refresh(): void {
    if (this.#closed) return;
    if (this.#handle === null) this.#notify();
    else this.#handle.service.refresh();
  }

  close(): void {
    this.#closed = true;
    this.#handle?.close();
    this.#handle = null;
  }

  #start(): Promise<GitHandle> {
    this.#opening ??= openGit(this.#root, this.#notify, this.#options).then(
      (handle) => {
        if (this.#closed) handle.close();
        else this.#handle = handle;
        return handle;
      },
      (error: unknown) => {
        this.#opening = null;
        throw error;
      },
    );
    return this.#opening;
  }
}
