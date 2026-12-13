export function apiError(status: number, code: string, message: string, headers: HeadersInit = {}) {
  return Response.json({ detail: { code, message } }, { status, headers: { "Cache-Control": "no-store", ...Object.fromEntries(new Headers(headers)) } });
}

import { isAdmin } from "./schedule";

export function adminRequired(request: Request) {
  return isAdmin(request)
    ? null
    : apiError(401, "UNAUTHORIZED", "A valid administrator token is required.", { "WWW-Authenticate": "Bearer" });
}

export function noCacheHeaders(etag?: string): HeadersInit {
  return { "Cache-Control": "no-cache", ...(etag ? { ETag: etag } : {}) };
}
