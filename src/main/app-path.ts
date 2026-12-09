import { isAbsolute, relative, resolve, sep } from "node:path";

export const APP_SCHEME = "app";
export const APP_HOST = "renderer";
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

function decodePathname(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

export function resolveAppPath(rootDir: string, requestUrl: string): string | null {
  const url = URL.parse(requestUrl);
  if (url?.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) {
    return null;
  }
  const pathname = decodePathname(url.pathname);
  if (pathname === null || pathname.includes("\0")) {
    return null;
  }
  const requested = pathname === "/" ? "/index.html" : pathname;
  const target = resolve(rootDir, `.${requested}`);
  const fromRoot = relative(rootDir, target);
  const escapesRoot = fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot);
  if (fromRoot === "" || escapesRoot) {
    return null;
  }
  return target;
}
