const MIME_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

export class ImageStore {
  readonly #urls = new Map<string, Promise<string>>();

  constructor(private readonly read: (path: string) => Promise<Uint8Array>) {}

  url(path: string): Promise<string> {
    const cached = this.#urls.get(path);
    if (cached !== undefined) {
      return cached;
    }
    const url = this.#load(path);
    this.#urls.set(path, url);
    url.catch(() => this.#urls.delete(path));
    return url;
  }

  clear(): void {
    for (const url of this.#urls.values()) {
      url.then(
        (created) => {
          URL.revokeObjectURL(created);
        },
        () => undefined,
      );
    }
    this.#urls.clear();
  }

  async #load(path: string): Promise<string> {
    const bytes = await this.read(path);
    const type = MIME_TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? "";
    return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  }
}
