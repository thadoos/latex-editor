const PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function isExternalUrl(url: string): boolean {
  return PROTOCOLS.has(URL.parse(url)?.protocol ?? "");
}
