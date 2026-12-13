import { isExternalUrl } from "../../../shared/external-url";
import { parseMarkdown } from "./render";

export type LinkTarget =
  | { readonly kind: "external"; readonly url: string }
  | { readonly kind: "anchor"; readonly slug: string }
  | { readonly kind: "file"; readonly path: string; readonly slug: string | null }
  | { readonly kind: "blocked" };

const BLOCKED: LinkTarget = { kind: "blocked" };
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function projectPath(fromPath: string, target: string): string | null {
  const parts = target.startsWith("/") ? [] : fromPath.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      if (parts.pop() === undefined) {
        return null;
      }
    } else if (part !== "" && part !== ".") {
      parts.push(part);
    }
  }
  return parts.length === 0 ? null : parts.join("/");
}

export function resolveLink(fromPath: string, href: string): LinkTarget {
  if (href === "" || href.startsWith("//")) {
    return BLOCKED;
  }
  if (href.startsWith("#")) {
    return { kind: "anchor", slug: decode(href.slice(1)) };
  }
  if (SCHEME.test(href)) {
    return isExternalUrl(href) ? { kind: "external", url: href } : BLOCKED;
  }
  const hash = href.indexOf("#");
  const path = projectPath(fromPath, decode(hash === -1 ? href : href.slice(0, hash)));
  if (path === null) {
    return BLOCKED;
  }
  return { kind: "file", path, slug: hash === -1 ? null : decode(href.slice(hash + 1)) };
}

export function headingLine(text: string, slug: string): number | null {
  const heading = parseMarkdown(text).find(
    (token) => token.type === "heading_open" && token.attrGet("id") === slug,
  );
  return heading?.map === null || heading === undefined ? null : heading.map[0] + 1;
}
