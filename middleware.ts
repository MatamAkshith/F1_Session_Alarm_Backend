import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const DEV_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "http://localhost:3000",
];

function getAllowedOrigins(): Set<string> {
  const configured = (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (process.env.NODE_ENV === "production") {
    return new Set(configured);
  }
  return new Set([...DEV_ORIGINS, ...configured]);
}

function applyCorsHeaders(headers: Headers, origin: string) {
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, If-Match, If-None-Match, Idempotency-Key",
  );
  headers.set("Access-Control-Max-Age", "86400");
  headers.append("Vary", "Origin");
}

export function middleware(request: NextRequest) {
  const origin = request.headers.get("origin");
  const allowedOrigins = getAllowedOrigins();
  const isAllowed = Boolean(origin && allowedOrigins.has(origin));

  if (request.method === "OPTIONS") {
    if (!isAllowed || !origin) {
      return new NextResponse(null, { status: 204 });
    }
    const preflight = new NextResponse(null, { status: 204 });
    applyCorsHeaders(preflight.headers, origin);
    return preflight;
  }

  const response = NextResponse.next();
  if (isAllowed && origin) {
    applyCorsHeaders(response.headers, origin);
  } else {
    response.headers.append("Vary", "Origin");
  }
  return response;
}

export const config = {
  matcher: ["/health", "/api/:path*"],
};
