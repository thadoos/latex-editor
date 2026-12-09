import { pathToFileURL } from "node:url";
import { net, protocol } from "electron";
import { APP_SCHEME, resolveAppPath } from "./app-path";
import { buildContentSecurityPolicy } from "./csp";

export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

export function handleAppProtocol(rootDir: string): void {
  const contentSecurityPolicy = buildContentSecurityPolicy({ devServer: false });
  protocol.handle(APP_SCHEME, async (request) => {
    const filePath = resolveAppPath(rootDir, request.url);
    if (filePath === null) {
      return new Response(null, { status: 404 });
    }
    try {
      const file = await net.fetch(pathToFileURL(filePath).toString());
      const headers = new Headers(file.headers);
      headers.set("Content-Security-Policy", contentSecurityPolicy);
      return new Response(file.body, { status: file.status, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}
