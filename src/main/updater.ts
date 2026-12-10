import { existsSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import electronUpdater, { type UpdateInfo } from "electron-updater";
import type { UpdateChannel, UpdateStatus } from "../shared/api";

function firstLine(message: string): string {
  return (
    message
      .split("\n")
      .find((line) => line.trim() !== "")
      ?.trim() ?? "Update check failed"
  );
}

function updatesSupported(): boolean {
  return app.isPackaged && existsSync(join(process.resourcesPath, "app-update.yml"));
}

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export interface UpdaterOptions {
  readonly channel: () => UpdateChannel;
  readonly onStatus: (status: UpdateStatus) => void;
}

export class Updater {
  #status: UpdateStatus;
  #timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: UpdaterOptions) {
    this.#status = {
      state: updatesSupported() ? "idle" : "unsupported",
      version: null,
      message: null,
    };
  }

  get status(): UpdateStatus {
    return this.#status;
  }

  start(): void {
    if (this.#status.state === "unsupported") {
      return;
    }
    const { autoUpdater } = electronUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = null;
    autoUpdater.on("checking-for-update", () => {
      this.#publish({ state: "checking", message: null });
    });
    autoUpdater.on("update-not-available", () => {
      this.#publish({ state: "current", version: null, message: null });
    });
    autoUpdater.on("update-available", (info: UpdateInfo) => {
      this.#publish({ state: "downloading", version: info.version, message: null });
    });
    autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
      this.#publish({ state: "ready", version: info.version, message: null });
    });
    autoUpdater.on("error", (error: Error) => {
      this.#publish({ state: "error", message: firstLine(error.message) });
    });
    void this.check();
    this.#timer = setInterval(() => void this.check(), CHECK_INTERVAL_MS);
  }

  async check(): Promise<void> {
    if (
      this.#status.state === "unsupported" ||
      this.#status.state === "downloading" ||
      this.#status.state === "ready"
    ) {
      return;
    }
    const { autoUpdater } = electronUpdater;
    autoUpdater.allowPrerelease = this.options.channel() === "beta";
    autoUpdater.allowDowngrade = false;
    await autoUpdater.checkForUpdates().catch((error: unknown) => {
      this.#publish({
        state: "error",
        message: firstLine(error instanceof Error ? error.message : String(error)),
      });
    });
  }

  install(): void {
    if (this.#status.state === "ready") {
      electronUpdater.autoUpdater.quitAndInstall();
    }
  }

  stop(): void {
    if (this.#timer !== null) {
      clearInterval(this.#timer);
    }
  }

  #publish(patch: Partial<UpdateStatus>): void {
    this.#status = { ...this.#status, ...patch };
    this.options.onStatus(this.#status);
  }
}
